// SPDX-License-Identifier: GPL-3.0-or-later
// No live interface is opened. Feed synthetic LAN frames to the production parser.
#define DIR "./"
#define main sampler_main
#include "../src/srdpi.c"
#undef main
#include <assert.h>

int main(void)
{
	uint8_t frame[128] = {0};
	struct pcap_pkthdr h = {0};
	const uint8_t query[] = {
		0x12,0x34,1,0,0,1,0,0,0,0,0,0,
		7,'e','x','a','m','p','l','e',3,'o','r','g',0,0,1,0,1
	};
	dpi = ndpi_init_detection_module(NULL);
	assert(dpi && !ndpi_finalize_initialization(dpi));
	frame[12] = 8;
	frame[14] = 0x45;
	frame[17] = 28 + sizeof(query);
	frame[22] = 64;
	frame[23] = IPPROTO_UDP;
	frame[26] = 192; frame[28] = 2; frame[29] = 5;
	frame[30] = 192; frame[32] = 2; frame[33] = 1;
	frame[34] = 0xa0; frame[35] = 0x20; frame[37] = 53;
	frame[39] = 8 + sizeof(query);
	memcpy(frame + 42, query, sizeof(query));
	h.len = h.caplen = 42 + sizeof(query);
	for (unsigned i = 0; i < h.len; i++) {
		struct pcap_pkthdr bad = {.len=i, .caplen=i};
		observe(NULL, &bad, frame);
	}
	assert(!used);
	frame[20] = 0x20;
	observe(NULL, &h, frame);
	assert(!used);
	frame[20] = 0;
	observe(NULL, &h, frame);
	assert(used == 1 && sampled == 1);
	assert(ndpi_get_upper_proto(flows[0].protocol.proto) == NDPI_PROTOCOL_DNS);
	struct tuple back = {0};
	frame[29] = 1; frame[33] = 5;
	frame[34] = 0; frame[35] = 53; frame[36] = 0xa0; frame[37] = 0x20;
	assert(parse(&back,frame+14,h.len-14));
	assert(!memcmp(&back,&flows[0].key,sizeof(back)));
	aggregate();
	assert(!used && flow_count == 1 && !publish(NULL));
	uint8_t ipv6[48] = {0x60,0,0,0,0,8,17,64};
	ipv6[45] = 8;
	struct tuple k = {0};
	assert(parse(&k, ipv6, 48) == 48 && k.version == 6);
	assert(!parse(&k, ipv6, 47));
	for (unsigned i = 1; i <= MAX_FLOWS + 8; i++) {
		frame[37] = i;
		observe(NULL, &h, frame);
	}
	assert(used == MAX_FLOWS && sampled == MAX_FLOWS + 1);
	aggregate();
	assert(!used);
	ndpi_exit_detection_module(dpi);
	return 0;
}
