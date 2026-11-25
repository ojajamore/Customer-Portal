import { useEffect, useState, type CSSProperties, type FC, type ReactNode } from 'react';
import { Button, ConfigProvider, Drawer, Grid, Layout, Menu } from 'antd';
import {
  BarsOutlined,
  LeftOutlined,
  LogoutOutlined,
  RightOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons';
import {
  CanAccess,
  pickNotDeprecated,
  useActiveAuthProvider,
  useIsExistAuthentication,
  useLink,
  useLogout,
  useMenu,
  useRouterContext,
  useRouterType,
  useTitle,
  useTranslate,
  useWarnAboutChange,
  type ITreeMenu,
  type TitleProps,
} from '@refinedev/core';

type AdminSiderProps = {
  Title?: FC<TitleProps>;
  meta?: Record<string, unknown>;
};

const drawerButtonStyles: CSSProperties = {
  borderTopLeftRadius: 0,
  borderBottomLeftRadius: 0,
  position: 'fixed',
  top: 64,
  zIndex: 999,
};

const theme = {
  components: {
    Layout: {
      siderBg: '#ffffff',
      lightSiderBg: '#ffffff',
      triggerBg: '#ffffff',
      lightTriggerBg: '#ffffff',
      triggerColor: '#4B0082',
      lightTriggerColor: '#4B0082',
    },
    Menu: {
      colorBgContainer: '#ffffff',
      colorItemBg: '#ffffff',
      colorItemText: '#2f1b4d',
      colorItemTextHover: '#4B0082',
      colorItemBgHover: '#fbf9ff',
      colorItemTextSelected: '#4B0082',
      colorItemBgSelected: '#eee6f5',
      itemBg: '#ffffff',
      itemColor: '#2f1b4d',
      itemHoverBg: '#fbf9ff',
      itemHoverColor: '#4B0082',
      itemSelectedBg: '#eee6f5',
      itemSelectedColor: '#4B0082',
      subMenuItemBg: '#ffffff',
    },
  },
};

const DefaultTitle: FC<TitleProps> = () => (
  <div className="admin-brand">
    <img src="/ojaja-logo.png" alt="OjajaMore logo" />
  </div>
);

export default function AdminSider({ Title, meta }: AdminSiderProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    document.body.classList.toggle('admin-sider-collapsed', collapsed);
    return () => document.body.classList.remove('admin-sider-collapsed');
  }, [collapsed]);

  const breakpoint = Grid.useBreakpoint();
  const isMobile = !breakpoint.lg;
  const translate = useTranslate();
  const TitleFromContext = useTitle();
  const RenderTitle = Title ?? TitleFromContext ?? DefaultTitle;
  const { menuItems, selectedKey, defaultOpenKeys } = useMenu({ meta });
  const isExistAuthentication = useIsExistAuthentication();
  const authProvider = useActiveAuthProvider();
  const { mutate: mutateLogout } = useLogout({
    v3LegacyAuthProviderCompatible: Boolean(authProvider?.isLegacy),
  });
  const { warnWhen, setWarnWhen } = useWarnAboutChange();
  const routerType = useRouterType();
  const Link = useLink();
  const { Link: LegacyLink } = useRouterContext();
  const ActiveLink = routerType === 'legacy' ? LegacyLink : Link;

  const handleLogout = () => {
    if (warnWhen) {
      const confirm = window.confirm(
        translate(
          'warnWhenUnsavedChanges',
          'Are you sure you want to leave? You have unsaved changes.',
        ),
      );

      if (confirm) {
        setWarnWhen(false);
        mutateLogout();
      }
    } else {
      mutateLogout();
    }
  };

  const renderTreeView = (
    tree: ITreeMenu[],
    currentSelectedKey: string | undefined,
    isCollapsed: boolean,
  ): ReactNode =>
    tree.map((item) => {
      const {
        children,
        icon,
        key,
        label,
        route,
        name,
        parentName,
        meta: itemMeta,
        options,
      } = item;
      const isRoute = !(
        pickNotDeprecated(itemMeta?.parent, options?.parent, parentName) !== undefined &&
        children.length === 0
      );
      const link = (to: string) => <ActiveLink to={to}>{label}</ActiveLink>;

      if (children.length > 0) {
        return (
          <CanAccess
            key={key}
            resource={name}
            action="list"
            params={{ resource: item }}
          >
            <Menu.SubMenu key={key} icon={icon ?? <UnorderedListOutlined />} title={label}>
              {renderTreeView(children, currentSelectedKey, isCollapsed)}
            </Menu.SubMenu>
          </CanAccess>
        );
      }

      return (
        <CanAccess key={key} resource={name} action="list" params={{ resource: item }}>
          <Menu.Item
            key={key}
            style={{ fontWeight: currentSelectedKey === key ? 'bold' : 'normal' }}
            icon={icon ?? (isRoute && <UnorderedListOutlined />)}
          >
            {link(route ?? '')}
            {!isCollapsed && currentSelectedKey === key && (
              <div className="ant-menu-tree-arrow" />
            )}
          </Menu.Item>
        </CanAccess>
      );
    });

  const renderMenu = (isCollapsed: boolean) => (
    <Menu
      className="admin-menu"
      theme="light"
      mode="inline"
      selectedKeys={[selectedKey]}
      defaultOpenKeys={defaultOpenKeys}
      onClick={() => {
        setDrawerOpen(false);
        if (isMobile) {
          setCollapsed(true);
        }
      }}
    >
      {renderTreeView(menuItems, selectedKey, isCollapsed)}
    </Menu>
  );

  const logoutLabel = translate('buttons.logout', 'Logout');

  const renderFooter = (
    isCollapsed: boolean,
    onCollapse: () => void,
    collapseLabel: string,
  ) => (
    <div className="admin-sider-footer">
      {isExistAuthentication && (
        <Button
          type="text"
          className="admin-logout"
          icon={<LogoutOutlined />}
          onClick={handleLogout}
          aria-label={logoutLabel}
          title={logoutLabel}
        >
          {!isCollapsed && logoutLabel}
        </Button>
      )}
      <Button
        type="text"
        className="admin-collapse"
        icon={isCollapsed ? <RightOutlined /> : <LeftOutlined />}
        onClick={onCollapse}
        aria-label={collapseLabel}
        title={collapseLabel}
      />
    </div>
  );

  const renderDrawer = () => (
    <>
      <Drawer
        open={drawerOpen}
        placement="left"
        closable={false}
        onClose={() => setDrawerOpen(false)}
        width={200}
        bodyStyle={{ padding: 0 }}
      >
        <Layout style={{ height: '100vh', background: '#ffffff' }}>
          <Layout.Sider
            className="admin-sider"
            theme="light"
            width={200}
            trigger={null}
            style={{ height: '100vh', overflow: 'hidden' }}
          >
            <RenderTitle collapsed={false} />
            {renderMenu(false)}
            {renderFooter(false, () => setDrawerOpen(false), 'Close sidebar')}
          </Layout.Sider>
        </Layout>
      </Drawer>
      <Button
        style={drawerButtonStyles}
        size="large"
        onClick={() => setDrawerOpen(true)}
        icon={<BarsOutlined />}
        aria-label="Open sidebar"
      />
    </>
  );

  const renderSider = () => (
    <Layout.Sider
      className="admin-sider"
      theme="light"
      width={200}
      collapsedWidth={80}
      collapsible
      collapsed={collapsed}
      onCollapse={setCollapsed}
      breakpoint="lg"
      trigger={null}
    >
      <RenderTitle collapsed={collapsed} />
      {renderMenu(collapsed)}
      {renderFooter(
        collapsed,
        () => setCollapsed((value) => !value),
        collapsed ? 'Expand sidebar' : 'Collapse sidebar',
      )}
    </Layout.Sider>
  );

  return (
    <ConfigProvider theme={theme}>
      {isMobile ? renderDrawer() : renderSider()}
    </ConfigProvider>
  );
}
