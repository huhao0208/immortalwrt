# SPDX-License-Identifier: Apache-2.0
include $(TOPDIR)/rules.mk

LUCI_TITLE:=Yunxing Max theme and dashboard
LUCI_DEPENDS:=+luci-theme-bootstrap +luci-mod-status
LUCI_PKGARCH:=all
# Preserve CSS custom properties and modern JS without legacy minifiers.
LUCI_MINIFY_CSS:=0
LUCI_MINIFY_JS:=0
PKG_NAME:=luci-theme-yunxing
PKG_VERSION:=1.0.0
PKG_RELEASE:=4
PKG_LICENSE:=Apache-2.0

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature
