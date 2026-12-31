# SR1010 本地上网管理后端

实验包 `sr1010-policy` 与同仓维护内核的 RTL8372N 驱动配套，内核提交由[测试构建](../../../.github/workflows/sr1010.yml)固定。管理页面由[云星主题](../luci-theme-yunxing/README.md)提供。适用于普通 br-lan 加直连 WAN 的 SR1010。已通过[整机编译与镜像检查](https://github.com/huhao0208/immortalwrt/actions/runs/52902606619)，尚未做真机验证或带宽测试。

## 接入约定

SR1010 默认 SquashFS 构建配置已选择 `CONFIG_PACKAGE_sr1010-policy=y`。首次安装时策略关闭；保留配置升级时已有策略可能沿用。使用系统 UCI 的 `srpolicy`，通过常规 UCI commit 和服务 reload 应用。不要向浏览器授权执行 tc、nft、conntrack 或任意命令。前端只需要本配置的 UCI 读写及单文件 `/var/run/srpolicy/status.json` 的只读权限。服务停止会清理策略。卸载前先停止并检查清理结果。

命名段 `policy.main` 的 enabled 为 0 或 1，lan 为逻辑网络名，uplink 为外网逻辑网络列表，默认 wan、wan6。设备段类型 device，每个独立终端一条，字段值均为字符串。

| 字段 | 说明 |
|---|---|
| enabled | 可选，0 为忽略该条 |
| mac | LAN 终端单播 MAC，不能重复 |
| mode | allow 正常、pause 暂停或 schedule 每日暂停 |
| start、end | schedule 必填，本地 24 小时 HH:MM，含开始不含结束，允许跨午夜，不允许相同 |
| upload | 0 不限速，1 到 2500 整数 Mbps。限的是设备发给网关 MAC 的入口流量 |
| port | 限速或下行优先级必填，lan1 至 lan4，须是真实接入交换机端口并属于 LAN 网桥 |
| priority | 0 沿用原队列，1 到 7 设置下行交换队列优先级。仅影响同一出口竞争，不能保证运营商处的时延 |
| download | 0 不限速，1 到 2500 整数 Mbps。实验性 RTL8372N 下行限速，须有驱动支持 |

示例仅用于说明字段。每天晚十点到次日早七点暂停，其余时间保留 25 Mbps 入口限速。

```uci
config device
    option mac '02:00:00:00:00:01'
    option mode 'schedule'
    option start '22:00'
    option end '07:00'
    option port 'lan2'
    option upload '25'
```

状态文件由服务原子替换，time 是 Unix 秒。不存在或过期时视为未知。state 为 disabled、applied、partial 或 error。applied 仅表示命令已成功且限速规则在下发时有 in_hw 回执，不证明实测生效。partial 表示已有加速连接清理未确认。error 时读取 reason，例如 hardware_rejected、offload_unconfirmed、tc_conflict、wrong_lan_port、invalid_policy_or_network。download_supported 和 priority_supported 只表示实验开关已打开，npu_native 固定为 false。保存、下发和实际测速须分开显示。

## 执行边界

- 新连接在独立 inet srpolicy 表的 forward 优先级 -5 处理，早于 fw4 默认加速准入。只匹配从指定 LAN 到已解析外网接口、源 MAC 命中的转发，排除 IPv4/IPv6 组播。没有改全局加速、输入链或其他防火墙表。单纯移除暂停即可恢复新连接，已结束的连接需由客户端重连。
- 暂停时按邻居表映射地址，只尝试移除从设备发起、路由查询为外网、已加速的 TCP/UDP 原始五元组。每设备最多处理 64 条，缺邻居、超限或失败会标 partial，重载可重试。不会清空全局连接。内核异步删除，地址漂移、无硬件标记、入站连接和策略路由仍可能导致遗漏。局域网代理中转、下游二次 NAT、随机 MAC、其他未列出的出口都可能使控制失效。不能作为严格隔离手段。
- 上传限速用物理口 ingress、源设备 MAC 与目的网关 MAC 联合匹配，flower skip_sw 加 police，超速丢包，不是排队整形。设备直连同网段 NAS 的单播不匹配；访问路由器本机、跨网段 NAS 或其他经网关转发的单播可能被限速。不要把下游路由器本身误当终端。终端换口须更新 port，网卡规则回执不能确认物理口选对。
- 为本服务预留 tc 优先级 47000 至 47191，只清理日志记录且身份匹配的过滤器，不删除共享 clsact。使用 /var/run 临时数据。限速器与其他 ACL 共享硬件资源。失败不降级到 CPU，不保证 nft 与各端口 tc 跨子系统原子提交，可能只应用部分规则。错误后停止服务核对，再恢复上次配置。全局关闭无定时进程，只有启用定时才按分钟检查，依赖正确的系统时间和时区。

## 下行实验补丁

本地内核仓的 sr1010-kernel 分支基线为 5051bf5d1。未验证 NPU 26 号表的每设备下行索引、方向和计量单位，未写 NPU 表或修改微码。实验设计使用 NPU 后方的 RTL8372N 硬件。未在 SR1010 上验证它对实际快转帧的命中。

1. 同仓 sr1010-kernel 的 b30b889ded7a3d828a83b8190489a828f84a045e 已包含该补丁，无需重复应用。仅从原始基线 5051bf5d1 构建时，才需在隔离的内核副本上对 kernel/sr1010-downlink.patch 做 git apply --check，成功后应用补丁。补丁不会由普通固件构建自动应用。内核内建驱动。当前 CONFIG_CMDLINE_FORCE=y，只有单独编译测试内核时在 CONFIG_CMDLINE 中显式加入 zx279133_rtl8372n.downlink_qos=1 才启用，普通构建保持关闭。若没有该能力，非零 download 或 priority 会返回 downlink_driver_unavailable，不下发本次新配置。
2. 实验开关占用交换机第二个 QoS 信任配置，并把 L2 模板未使用的第八字段改为 SVID。下行规则从用户口 tc egress 映射到交换机 CPU8 入口，匹配网关源 MAC、终端目的 MAC、私有 SVID 59 至 62。目的为组播、缺少精确 MAC 或非限速和优先级的动作均拒绝。启用 CPU8 规则前先读回未命中放行位。规则修改期间可能短时不限速。
3. 使用已有的严格优先级队列映射，不改根队列。高优先级持续满载可能挤占低优先级带宽。64 个计量器由双向限速共享，纯优先级规则还受 32 个计数器限制。网关发给终端的本机和跨网段流量也可能被限速。现有 ingress qdisc 与 clsact 冲突时不能添加下行，返回 needs_clsact，不替换用户队列。
4. 测试时先只给一个终端配置 download=100，另一个终端接同一透明 AP。分别在同口、异口测试多流大包及小包，确认目标被限、同口对照不被限，NPU 仍命中。再对共享出口制造竞争，比较 priority=0、6 的吞吐及 p95 时延。不能仅凭 in_hw 判定有效。若存在串限、不命中、未匹配流量丢包或明显性能回退，立即停用服务，移除实验启动参数并用原内核复核。停止服务不释放启动时预留的信任配置。

## 验收

离线执行 `sh -n files/init && sh -n files/apply && python3 -B tests/test_policy.py && python3 -B tests/check_driver.py`。测试替代所有网络命令，不对宿主执行网络操作，不验证目标机 nft 或 tc 语法。驱动检查从 git 读取固定基线，在临时目录验证补丁，用主机 C 编译器和模拟寄存器单测两个新增函数，不等于构建或启动完整内核。

真机验证应使用有现场恢复条件的测试设备。先记录关闭策略时相同流量的吞吐、时延、CPU、加速计数与同网段 NAS 速度；再分别验证启用空策略、单个限速、多设备并发、跨午夜暂停及恢复。检查 tc 的 in_hw 与命中计数、IPv4 和 IPv6 的已有长连接及新连接、PPPoE、IPTV、代理、换口、重启、软件卸载、失败清理。未限速设备吞吐损失不超过 3%、CPU 增幅不超过 5 个百分点是目标，尚无实测数据。未通过前保持默认停用。
