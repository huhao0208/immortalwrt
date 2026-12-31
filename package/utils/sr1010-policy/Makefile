# SPDX-License-Identifier: GPL-2.0-only
include $(TOPDIR)/rules.mk

PKG_NAME:=sr1010-policy
PKG_RELEASE:=1
PKG_LICENSE:=GPL-2.0-only
PKGARCH:=all

include $(INCLUDE_DIR)/package.mk

define Package/sr1010-policy
  SECTION:=net
  CATEGORY:=Network
  TITLE:=SR1010 local device access and RTL8372N hardware QoS
  DEPENDS:=@TARGET_zte_zx279133 +firewall4 +rpcd +jq +ip-full +conntrack +tc-full +kmod-sched-flower +kmod-sched-act-police +flock
endef

define Package/sr1010-policy/conffiles
/etc/config/srpolicy
endef

define Build/Compile
endef

define Package/sr1010-policy/install
	$(INSTALL_DIR) $(1)/etc/config $(1)/etc/init.d $(1)/usr/libexec/srpolicy
	$(INSTALL_CONF) ./files/config $(1)/etc/config/srpolicy
	$(INSTALL_BIN) ./files/init $(1)/etc/init.d/srpolicy
	$(INSTALL_BIN) ./files/apply $(1)/usr/libexec/srpolicy/apply
	$(INSTALL_DATA) ./files/*.jq ./files/*.awk $(1)/usr/libexec/srpolicy/
endef

$(eval $(call BuildPackage,sr1010-policy))
