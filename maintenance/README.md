# 云星 Max 轻量主题 2.4.6

[小米授权生成器](downloads/generate-xiaomi.sh) · [生成与配对指南](sr1010-access/GENERATOR.md)

[下载主题包](downloads/yunxing-lite-2.4.6.tar.gz) · [SHA-256 校验文件](downloads/yunxing-lite-2.4.6.sha256) · [安装和回退](yunxing-lite/README.md)

适用于中兴 SR1010 的 ImmortalWrt 25.12.1、LuCI 26.187.07797~ed7692c 和 Bootstrap。此目录独立维护，不改变固件编译时选用的[默认主题](../package/utils/luci-theme-yunxing/README.md)。

## 首次安装

1. 在电脑上把主题包和校验文件下载到同一目录，运行 `shasum -a 256 -c yunxing-lite-2.4.6.sha256`。校验失败时停止。
2. 按[安装与切换](yunxing-lite/README.md#安装与切换)操作。压缩包只能在路由器临时目录解压，不能上传到固件升级或软件包管理页面。
3. 安装脚本只注册主题，已安装时会拒绝覆盖。请保留 Bootstrap 和独立管理连接。需要恢复时可切回 Bootstrap。

## 组件与边界

- [主题源码](yunxing-lite/)包含登录页、首页、设备、应用、设置和七个文件的校验清单。主题包只包含该目录。
- [小米组网](sr1010-access/)单独提供两端通用源码和安装模板。适配范围为 BE6500 Pro RD08 1.1.123 有线中继。设备归属、主网控制和灯控需要另行部署及配对。模板不能直接安装。不得公开家庭专用脚本、凭据或系统备份。HTTP 管理连接不提供传输加密。
- [芯片温度助手](sr1010-tempinfo/)和[温度读取权限](sr1010-temperature-acl/)独立提供。仅在实机缺少对应功能时按说明处理。

## 本地验证

在仓库根目录运行以下命令。前端使用 Node.js，设备相关测试使用 Python 3 和本地模拟数据，不需要连接路由器。

```sh
sh maintenance/yunxing-lite-checks/run.sh
python3 -B maintenance/sr1010-tempinfo/test.py
for name in test test_cache test_install test_lights; do
  python3 -B "maintenance/sr1010-access/$name.py" || exit 1
done
```

`test_change.py` 供隔离环境生成用例，`test_pair.py` 使用模拟设备核验首次配对和换机。以上检查不包含无线重载、断电和刷机。

使用 Python 3.9 或更新版本运行 `python3 maintenance/pack-theme.py`，按源码清单重新生成压缩包和校验文件。
