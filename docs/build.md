# SR1010 编译与维护

[返回首页](../README.md) · [硬件和槽位资料](../target/linux/zte/README.md)

## 先区分两种构建

| 路径 | 模板 | 结果 |
| --- | --- | --- |
| [GitHub Actions](../.github/workflows/sr1010.yml) | 按固定 SHA-256 校验的上游 v1.2.0，沿用已有启动程序 | 单个测试镜像、软件包清单、校验文件，另附可选分析包 |
| 本地 Linux | 自备指定中兴原厂模板 | 生成两种启动程序版本，见下文 |

两种模板不可直接互换。工作流的模板来源用于构建，与设备上的在线更新源相互独立。工作流只在维护分支推送或手动触发时构建，附件保留 7 天，无自动发布和刷机步骤。

更新内核时先维护同仓 `sr1010-kernel`，然后同步工作流里的内核提交和下方检出命令。不要把内核目录合并到固件分支。软件源提交统一固定在 [feeds.conf.default](../feeds.conf.default)。配置脚本在本地 feeds 中接入主题，并解除此机型的 SMB 对 wsdd2 网络发现服务的强制选择。更新 feeds 后请重新运行配置脚本。脚本会备份已有 `.config` 到 `tmp/.config.before-sr1010`，再次运行会覆盖这份备份。

## 获取源码

以下命令从同一个终端依次执行。请使用全新目录，保留脚本要求的目录名。

```sh
mkdir sr1010-build
cd sr1010-build
git clone --single-branch --branch sr1010-maint https://github.com/huhao0208/immortalwrt.git
git clone --single-branch --branch sr1010-kernel https://github.com/huhao0208/immortalwrt.git linux-mainline-zte-zxslc-sr1010/linux-6.18.38
git -C linux-mainline-zte-zxslc-sr1010/linux-6.18.38 checkout --detach b30b889ded7a3d828a83b8190489a828f84a045e
```

## 编译

先按照 [ImmortalWrt 官方构建文档](https://immortalwrt.org/docs/guide-developer/toolchain/install-buildsystem)
安装 Linux 编译依赖。编译前确认没有自定义 `feeds.conf` 覆盖仓库固定版本。

```sh
cd immortalwrt

./scripts/feeds update -a
./scripts/feeds install -a

SR1010_VENDOR_TEMPLATE=/绝对路径/原厂升级包.bin \
  ./scripts/configure-sr1010-flash.sh
make -j$(nproc)
```

原厂升级包（需要 `V1.0.0.2B7.8000`）不在本仓库中，构建时取其中的 U-Boot 和版本头。
mcfast 的 eBPF 程序由主机上的 `clang` 编译，需要先安装带 BPF 目标的 clang 和 LLVM。

配置脚本默认使用相邻目录中的内核：

```text
../linux-mainline-zte-zxslc-sr1010/linux-6.18.38
```

如果内核位于其他位置，可以显式指定绝对路径：

```sh
KERNEL_TREE=/absolute/path/to/linux-6.18.38 \
  SR1010_VENDOR_TEMPLATE=/绝对路径/原厂升级包.bin \
  ./scripts/configure-sr1010-flash.sh

make -j$(nproc)
```

内核目录必须是 `<目录>/linux-mainline-zte-zxslc-sr1010/linux-6.18.38`，
与 `<目录>/immortalwrt` 并列，脚本会检查。

本地构建在 `bin/targets/zte/zx279133/` 下生成两个文件。

```text
immortalwrt-zte-zx279133-zte_zxslc-sr1010-flash-squashfs-sysupgrade.bin
immortalwrt-zte-zx279133-zte_zxslc-sr1010-flash-squashfs-sysupgrade-stock-uboot.bin
```

第一个带一处 U-Boot 补丁，解除原厂 U-Boot 对内核约 8 MiB 的限制。
第二个保持原厂 U-Boot 不变，只有内核 FIT 小于约 8 MB 时才能启动。
镜像放不进固件槽时，打包脚本会报错并停止。

## 验证范围

工作流检查默认配置、内核开关、策略测试、软件包清单、镜像布局和 SquashFS 内文件。使用对应构建目录的主机工具运行 [镜像内容检查](../scripts/check-yunxing.py)。下载 Actions 附件后，在两个解压目录分别运行 `sha256sum -c SHA256SUMS`，macOS 可用 `shasum -a 256 -c SHA256SUMS`。校验只能确认文件一致性。

硬件验收需要有本地恢复条件的测试设备。记录同条件的吞吐、时延、CPU 和内存，再分别验证 QoS、SMB、采样开启与停用，以及重启后的状态。上游测速和切换记录见[设备资料](../target/linux/zte/README.md)，不代表当前版本已经完成实机验收。

## 本地整理发布候选文件

固件报告的版本号来自 git：`r<提交数>-<提交 id>`，例如 `r38035-d301503f3e`。
路由器上的固件更新按这个版本号判断有没有新版本，提交数越大越新；
GitHub 发布的 tag 和标题可以随便起。

```sh
./scripts/release-sr1010.sh
```

脚本要求工作区没有未提交的修改、分支已经 push（否则版本号里的提交 id
指向最后一次 push 的提交），编译后检查根文件系统里的版本号，再把镜像复制成
`bin/release/sr1010-owrt-<版本号>.bin`。正式发布需单独决定并操作，脚本不会上传。发布时
**文件名不要改**：路由器从文件名里读版本号，并按 GitHub 给出的 SHA-256 校验下载的镜像。

合并 ImmortalWrt 上游的新版本后，如果根目录又出现了 `version` 和 `version.date`
（上游用它们固定版本号），要再删掉，脚本会提示。

## 刷机与切换

- **先确认正在运行的升级程序。** 旧版从槽 1 升级会覆盖原厂槽 0。下载新镜像不会改变旧系统的写入目标，禁止用旧版直接升级来首次部署本方案。
- 本版从逻辑槽 1（`firmware-slot2`）运行时，LuCI、在线更新和 `sysupgrade` 只更新槽 1。槽 0（`firmware-slot1`）只读校验。执行 `zte-fwslot check-upgrade <镜像>` 可只读检查。分区布局、双槽校验、序号或可用空间异常均拒绝升级。
- 进入内存并卸载旧根后，先擦除槽 1 旧启动头，再改写正文，逐字节回读并核对 CRC 后才写新头。失败停止，不继续清理共享分区中的 .owrt。写入中断可能丢失原来的 ImmortalWrt，网络管理可能中断，需现场串口救援。模拟通过不能保证断电后自动回原厂。
- LuCI“系统 → 固件槽位”或 `zte-fwslot switch`：手动改写另一槽的版本头，让它成为下次启动，
  例如回到原厂系统。切换前会按原厂头部的 CRC 检查该槽位：U-Boot 选中了却起不来的槽，
  不会自动换成另一个（内核超过原厂 U-Boot 的限制时实测如此）。
- 从原厂系统回到 ImmortalWrt：在原厂网页里再刷一次镜像。**不要用原厂的 `fw_flashing -v switch`**：
  它就地改写另一个槽的版本头而不先擦除，NAND 只能把位从 1 变 0，写进去的是新旧字节按位与的结果，
  序号不会变大、CRC2 也会错，工具却报告成功。此结论来自上游实机记录。
  详细说明和实测数据见 [target/linux/zte/docs/vendor-slots.md](../target/linux/zte/docs/vendor-slots.md)。
- 复位键：短按重启，按住 5 秒恢复出厂设置。

## 默认设置

- LAN 地址：<http://192.168.5.1/>，用户名 `root`，默认密码为空
- 状态灯：WAN 能上网时为白色，否则为红色；插口旁的五个灯跟随各自端口的连接状态

## 内存启动（initramfs）

在独立工作目录准备好相同的源码、内核和 feeds。调试镜像仅在 RAM 运行，不得用作升级包。

```sh
./scripts/configure-sr1010-initramfs.sh
make -j$(nproc)
```

产物是 `bin/targets/zte/zx279133/immortalwrt-zte-zx279133-zte_zxslc-sr1010-initramfs.itb`。

不要将 ITB 加载到 `0x82000000`，该地址可能与展开后的内核重叠。建议使用：

```text
tftpboot 0x88000000 immortalwrt-zte-zx279133-zte_zxslc-sr1010-initramfs.itb
bootm 0x88000000
```

内核和设备树的 load/entry 地址为 `0x80200000`。

内存启动后的信息：

- 串口：`115200n8`
- LAN：`lan1`–`lan4`
- LAN 地址：<http://192.168.1.1/>（initramfs 镜像）
- WAN：`eth0`
