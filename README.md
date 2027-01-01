# 云星 Max · 中兴 SR1010

[小米授权生成器和使用说明](maintenance/sr1010-access/GENERATOR.md)

[![测试构建](https://github.com/huhao0208/immortalwrt/actions/workflows/sr1010.yml/badge.svg?branch=sr1010-maint)](https://github.com/huhao0208/immortalwrt/actions/workflows/sr1010.yml)
[使用说明](package/utils/luci-theme-yunxing/README.md) · [轻量主题 2.4.6 下载与安装](maintenance/README.md) · [编译与维护](docs/build.md) · [硬件资料](target/linux/zte/README.md)

面向 **ZTE / ZXSLC SR1010（ZX279133，ARM64）** 的个人维护固件。基于 ImmortalWrt 25.12.1 和 Linux 6.18.38，提供简体中文 LuCI 界面，默认使用云星 Max 主题，保留 Bootstrap 备用。

> **当前为测试构建，尚未通过本维护版的真机验收。** 构建成功只说明编译与自动检查通过。请勿把测试附件直接用于家庭主路由，也不要用于其他型号。

> **保留原厂槽 0**　只有运行本版升级程序后，后续升级才固定写入槽 1。旧版从槽 1 直接上传新镜像会覆盖槽 0。请先阅读[升级与恢复限制](docs/build.md#刷机与切换)。

## 从哪里开始

| 入口 | 常用操作 |
| --- | --- |
| 首页 | 查看网络、网口、设备性能和连接设备概况 |
| 设备 | 查看终端，按 MAC 设置允许上网、暂停、跨夜定时或限速 |
| 应用 | 安装与管理软件，查看基础流量统计，按需启用深度分析 |
| 设置 | 搜索上网、路由、DHCP、DNS、电视组播、USB 存储、备份和系统切换 |

全新安装的管理地址为 [192.168.5.1](http://192.168.5.1/)。首次进入后请设置管理员密码。保留配置升级时，管理地址、主题、服务开关和更新源可能沿用旧值。

## 默认配置

| 功能 | 全新安装 |
| --- | --- |
| 网络与电视 | IPv6、PPPoE、防火墙、硬件流量卸载、多 WAN、多拨、omcproxy、mcfast、rtp2httpd |
| 代理与 VPN | 保留 FlowProxy 分流、WireGuard 和 ZeroTier。代理服务由其他设备提供，不预装 dae |
| [上网管理与硬件 QoS](package/utils/sr1010-policy/README.md) | 预装，默认关闭。实验性下行限速和优先级默认不可用 |
| USB 与 SMB | 支持 ext4、FAT、exFAT。文件共享预装，默认不自启，不自动共享磁盘 |
| [流量分析](package/utils/sr1010-dpi/README.md) | 预装 nlbwmon 基础统计。深度分析另装，首次安装默认关闭，采样可能低估流量 |
| LXC 等扩展 | 按需安装，软件源、内核依赖和可用空间需匹配 |
| 中兴组网 | 预装的控制器默认开启。连接子路由前请检查无线名称和密码 |
| 固件更新 | 保留手动检查，默认关闭每天自动检查。更新源为本仓库的 GitHub Releases |

## 测试包与正式更新

进入 [Actions](https://github.com/huhao0208/immortalwrt/actions/workflows/sr1010.yml)，选择对应提交的成功构建，在 Artifacts 区域获取附件。附件保留 7 天。解压后按[校验步骤](docs/build.md#验证范围)核对文件。

- `sr1010-untested` 包含测试镜像、软件包清单和 SHA-256 校验文件。
- `sr1010-optional-dpi` 包含同次构建的采样插件和依赖。只在需要时安装，请勿绕过软件包签名检查。

设备的“固件更新”只查询 [正式发布](https://github.com/huhao0208/immortalwrt/releases)，不会获取 Actions 测试包。没有正式版时，手动检查可能提示未找到发布。升级前请核对来源并备份配置。系统切换涉及双槽位，请先阅读[切换与恢复注意事项](docs/build.md#刷机与切换)。

## 单仓维护

| 分支 | 用途 |
| --- | --- |
| [sr1010-maint](https://github.com/huhao0208/immortalwrt/tree/sr1010-maint) | 固件、云星主题、设备服务和[默认配置](configs/zte_zx279133_sr1010_squashfs.config) |
| [sr1010-kernel](https://github.com/huhao0208/immortalwrt/tree/sr1010-kernel) | Linux 6.18.38 与设备驱动，由[工作流](.github/workflows/sr1010.yml)固定具体提交 |

感谢 [ImmortalWrt](https://github.com/immortalwrt/immortalwrt/releases/tag/v25.12.1)、[cnjn 的 SR1010 适配](https://github.com/cnjn/immortalwrt/releases/tag/v1.2.0)及[内核适配](https://github.com/cnjn/linux-mainline-zte-zxslc-sr1010/commit/5051bf5d1e656405826f57802ae416162b1c2c1f)。
项目沿用 [GPL-2.0-only](COPYING)，各组件按各自声明的许可证分发。
