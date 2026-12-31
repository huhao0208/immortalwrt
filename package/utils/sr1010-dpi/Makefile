# SPDX-License-Identifier: GPL-3.0-or-later
include $(TOPDIR)/rules.mk

PKG_NAME:=sr1010-dpi
PKG_RELEASE:=1
PKG_LICENSE:=GPL-3.0-or-later

include $(INCLUDE_DIR)/package.mk

define Package/sr1010-dpi
  SECTION:=net
  CATEGORY:=Network
  TITLE:=SR1010 local sampled protocol and application statistics
  DEPENDS:=@TARGET_zte_zx279133 +libndpi +libpcap
endef

define Package/sr1010-dpi/conffiles
/etc/config/srdpi
endef

define Build/Compile
	$(TARGET_CC) $(TARGET_CPPFLAGS) $(TARGET_CFLAGS) -I$(STAGING_DIR)/usr/include/ndpi \
		-o $(PKG_BUILD_DIR)/srdpi $(PKG_BUILD_DIR)/srdpi.c $(TARGET_LDFLAGS) \
		-lndpi -lpcap -lm -lpthread
endef

define Package/sr1010-dpi/install
	$(INSTALL_DIR) $(1)/etc/config $(1)/etc/init.d $(1)/usr/sbin
	$(INSTALL_CONF) ./files/config $(1)/etc/config/srdpi
	$(INSTALL_BIN) ./files/init $(1)/etc/init.d/srdpi
	$(INSTALL_BIN) $(PKG_BUILD_DIR)/srdpi $(1)/usr/sbin/
endef

$(eval $(call BuildPackage,sr1010-dpi))
