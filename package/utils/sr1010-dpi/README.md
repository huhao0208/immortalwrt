# SR1010 可选本地流量分析

基础统计沿用 nlbwmon。sr1010-dpi 是独立的 nDPI 5.0 采样插件，只在用户开启后运行。默认配置选 m，构建 APK，不放入基础镜像。GitHub 测试构建的 sr1010-optional-dpi 附件含同次构建的插件、libndpi、libpcap1 和 SHA256SUMS。未向公共软件源发布。使用与固件匹配、签名可信的包，不要绕过签名检查。

## 接口

- 服务 srdpi。UCI 包 srdpi，命名段 main 类型 analysis，enabled 是字符串 0 或 1。全新安装默认 0，通过 LuCI 保存应用触发服务重载。上次安装遗留配置可能沿用。
- 关闭时无采集进程，基础统计不受影响。停用后再卸载。服务仅读取 LAN 逻辑接口的设备名，不创建转发规则、不调整加速或队列。
- LuCI 可读取 /var/run/srdpi/status.json，state 取 running、disabled、error。reason 包括 none、lan_unavailable、engine_unavailable、capture_unavailable、capture_interrupted。time 为 Unix 秒。文件缺失或长时间未更新时请显示未确认。
- packets 是采集回调收到的包数，sampled 是已计入样本的包数，flows 为各窗口观察到的连接样本数。apps 每项含 name、category、flows、bytes。bytes 仅计入采样 IP 数据长度。计数从进程启动累计，重新启用清零，同一长连接跨窗口会被重复计作连接样本。
- 仅统计可见的单播 TCP/UDP，忽略分片、IPv6 扩展头、截断帧等。硬件加速、加密、下游二次 NAT 会影响准确性。未识别流量可显示为 Unknown。不能据此计算全网用量或还原浏览记录。

## 性能与隐私

每 10 秒打开一次非混杂采样窗口，最长约 1 秒或 384 包。每窗口最多 128 条双向流，每流最多交给 nDPI 分析前 12 包。采样窗口之间关闭 libpcap，进程降低调度优先级。仅按协议与类别保留 64 组汇总，其余归入 Other。快照在内存文件系统中原子替换，不保存原始报文、网址、终端地址或外部历史，也不发送到云端。时间及数量限制不等于 CPU 使用率上限。

## 验证

在装有兼容的 nDPI 5.0、libpcap 开发文件和 jq 的主机上运行 tests/check.sh，必要时通过 CPPFLAGS 指定 ndpi_api.h 目录，通过 LIBS 指定链接参数。测试只向解析器输入合成帧，不打开真实网卡。固件构建核对 SMB 软件包、关闭状态和空共享配置，并确认默认镜像不含 LXC 或深度分析插件。实机还需在相同条件下对比未安装、安装未启用和启用后的内存、CPU、延迟、硬件命中率和转发吞吐，检查停用及卸载。
