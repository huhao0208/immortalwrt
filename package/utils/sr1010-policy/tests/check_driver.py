"""Validate patch context and compile the two new helpers against a small MDIO model."""
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

base = '5051bf5d1e656405826f57802ae416162b1c2c1f'
driver = 'drivers/net/ethernet/zte/zx279133-rtl8372n.c'
patch = Path(__file__).resolve().parents[1]/'kernel/sr1010-downlink.patch'
with TemporaryDirectory() as temp:
    tmp = Path(temp)
    src = tmp/driver
    src.parent.mkdir(parents=True)
    src.write_bytes(subprocess.check_output(['git','show',base+':'+driver],cwd=patch.parent))
    for options in (['--check'], []):
        subprocess.run(['git','apply','--whitespace=error',*options,str(patch)],cwd=tmp,check=True)
    data = src.read_text()
    harness = r"""
#include <assert.h>
#include <stdbool.h>
#include <errno.h>
#include <stdint.h>
#include <string.h>
typedef uint32_t u32;
#define BIT(x) (1U<<(x))
#define VLAN_VID_MASK 4095
#define RTL8372N_TRANSPORT_VID_BASE 55
#define FLOW_DISSECTOR_KEY_ETH_ADDRS 1
#define FLOW_ACTION_POLICE 1
#define FLOW_ACTION_PRIORITY 2
struct rtl8372n_acl_match { u32 info_data,info_mask; unsigned short data[8],mask[8]; };
struct rtl8372n_acl_entry { struct rtl8372n_acl_match match[1]; unsigned templates,port; bool downlink; };
struct flow_action_entry { int id; };
struct eth { unsigned char src[6],dst[6]; };
struct flow_match_eth_addrs { struct eth *key,*mask; };
struct flow_rule {struct flow_match_eth_addrs eth; struct flow_action_entry action[2]; };
#define flow_rule_match_key(r,key) ((r)->eth.mask != NULL)
#define flow_rule_match_eth_addrs(r,out) (*(out)=(r)->eth)
#define flow_action_for_each(i,a,actions) for ((i)=0;(i)<2 && ((a)=&(*(actions))[i]);(i)++)
#define is_broadcast_ether_addr(x) (!memcmp((x),"\xff\xff\xff\xff\xff\xff",6))
#define is_valid_ether_addr(x) (!((x)[0]&1) && memcmp((x),"\0\0\0\0\0\0",6))
#define ether_addr_equal(a,b) (!memcmp(a,b,6))
struct mdio_device { u32 permit,enabled; bool deny; };
static int rtl8372n_modify_reg(struct mdio_device *m,int reg,u32 mask,u32 bits){
    u32 *p=reg==RTL8372N_ACL_UNMATCH_PERMIT ? &m->permit : &m->enabled;
    if (m->deny && p==&m->permit) return 0;
    if (bits && p==&m->enabled) assert(m->permit & BIT(8));
    *p=(*p & ~mask)|bits; return 0;
}
static int rtl8372n_read_reg(struct mdio_device *m,int reg,u32 *v){
    *v=reg==RTL8372N_ACL_UNMATCH_PERMIT ? m->permit : m->enabled; return 0;
}
"""
    definitions = ['CPU_PORT','ACL_TAG_STAG','ACL_ACTIVE_PORT_SHIFT','ACL_UNMATCH_PERMIT','ACL_PORT_ENABLE']
    harness = ''.join(next(l for l in data.splitlines() if l.startswith('#define RTL8372N_'+n+'\t'))+'\n' for n in definitions) + harness
    for name in ('rtl8372n_downlink_match','rtl8372n_downlink_enable'):
        start=data.index('static int '+name+'(')
        harness+=data[start:data.index('\n}',start)+2]+'\n'
    harness+=r"""
int main(void) {
    struct mdio_device hw={.enabled=0xf0,.deny=true};
    struct eth key={{2,0,0,0,0,1},{2,0,0,0,0,2}}, mask;
    struct flow_rule rule={{&key,&mask},{{1},{2}}};
    struct rtl8372n_acl_entry e={.templates=1,.port=4};
    memset(&mask,255,sizeof(mask));
    assert(rtl8372n_downlink_enable(&hw,true)==-EIO && hw.enabled==0xf0);
    hw.deny=false;
    assert(!rtl8372n_downlink_enable(&hw,true) && hw.enabled==0x1f0);
    assert(!rtl8372n_downlink_enable(&hw,false) && hw.enabled==0xf0);
    for (int i=4;i<=7;i++) {
        e.port=i;
        e.match[0].data[0]=0x1234;
        assert(!rtl8372n_downlink_match(&e,&rule));
        assert(e.downlink && e.match[0].data[7]==55+i && e.match[0].mask[7]==4095);
        assert(e.match[0].data[0]==0x1234 && (e.match[0].info_data>>11)==256);
    }
    mask.dst[5]=0;
    assert(rtl8372n_downlink_match(&e,&rule)==-EOPNOTSUPP);
    mask.dst[5]=255; key.dst[0]=1;
    assert(rtl8372n_downlink_match(&e,&rule)==-EOPNOTSUPP);
    key.dst[0]=2; rule.action[1].id=3;
    assert(rtl8372n_downlink_match(&e,&rule)==-EOPNOTSUPP);
    return 0;
}
"""
    (tmp/'check.c').write_text(harness)
    subprocess.run(['cc','-std=c11','-Wall','-Wextra','-Werror','check.c','-o','check'],cwd=tmp,check=True)
    subprocess.run([tmp/'check'],check=True)
    print('Patch applies; isolated ACL encoding and MDIO ordering checks passed.')
