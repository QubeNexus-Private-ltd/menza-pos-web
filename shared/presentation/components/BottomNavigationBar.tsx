import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Home,
  UtensilsCrossed,
  ClipboardCheck,
  LayoutGrid,
  Settings,
  Building2,
  Store,
  Crown,
} from 'lucide-react-native';
import { useTheme } from '../../core/theme/ThemeContext';

export type NavTabKey =
  | 'dashboard'
  | 'catalog'
  | 'pos'
  | 'tables'
  | 'more'
  | 'roles'
  | 'config'
  | 'directory'
  | 'superadmin'
  | 'planCreator'
  | 'reports'
  | 'printer'
  | 'bankAccount';

interface BottomNavigationBarProps {
  activeTab: NavTabKey;
  onTabChange: (tab: NavTabKey) => void;
  isSuperAdmin?: boolean;
  isTableOrderingAllowed?: boolean;
}

export const BottomNavigationBar: React.FC<BottomNavigationBarProps> = ({
  activeTab,
  onTabChange,
  isSuperAdmin = false,
  isTableOrderingAllowed = true,
}) => {
  const insets = useSafeAreaInsets();
  const { theme, isDark } = useTheme();

  const standardTabs = [
    { key: 'dashboard' as NavTabKey, label: 'Home', icon: Home },
    { key: 'catalog' as NavTabKey, label: 'Menu', icon: UtensilsCrossed },
    { key: 'pos' as NavTabKey, label: 'POS Terminal', icon: ClipboardCheck },
    ...(isTableOrderingAllowed ? [{ key: 'tables' as NavTabKey, label: 'Tables', icon: LayoutGrid }] : []),
    { key: 'more' as NavTabKey, label: 'Settings', icon: Settings },
  ];

  const tabs = isSuperAdmin
    ? [
        { key: 'dashboard' as NavTabKey, label: 'Overview', icon: Home },
        { key: 'directory' as NavTabKey, label: 'Outlets', icon: Building2 },
        { key: 'superadmin' as NavTabKey, label: 'Onboard', icon: Store },
        { key: 'planCreator' as NavTabKey, label: 'Plans', icon: Crown },
        { key: 'more' as NavTabKey, label: 'Settings', icon: Settings },
      ]
    : standardTabs;

  const bottomPadding = Math.max(insets.bottom, Platform.OS === 'ios' ? 14 : 8);
  const accentColor = isDark ? theme.gold : '#F97316';
  const inactiveColor = isDark ? theme.inactiveTabIcon : '#4B5563';

  return (
    <View
      style={[
        styles.navContainer,
        {
          backgroundColor: isDark ? theme.dockBg : '#FFFFFF',
          borderTopColor: isDark ? theme.border : '#EAE4DC',
          paddingBottom: bottomPadding,
        },
      ]}
    >
      <View style={styles.tabRow}>
        {tabs.map((tab) => {
          const isActive =
            activeTab === tab.key ||
            (tab.key === 'more' && ['roles', 'config', 'reports', 'printer', 'bankAccount'].includes(activeTab));
          const IconComponent = tab.icon;

          return (
            <TouchableOpacity
              key={`nav-${tab.key}`}
              style={styles.tabItem}
              onPress={() => onTabChange(tab.key)}
              activeOpacity={0.75}
            >
              <View style={styles.iconWrapper}>
                <IconComponent
                  size={22}
                  color={isActive ? accentColor : inactiveColor}
                  strokeWidth={isActive ? 2.4 : 1.9}
                />
              </View>

              <Text
                style={[
                  styles.tabLabel,
                  { color: isActive ? accentColor : inactiveColor },
                  isActive && styles.tabLabelActive,
                ]}
                numberOfLines={1}
              >
                {tab.label}
              </Text>

              {isActive ? (
                <View style={[styles.activeIndicatorBar, { backgroundColor: accentColor }]} />
              ) : (
                <View style={styles.activeIndicatorSpacer} />
              )}
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  navContainer: {
    borderTopWidth: 1,
    paddingTop: 8,
    shadowColor: '#1E293B',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 8,
  },
  tabRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 6,
  },
  tabItem: {
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    paddingVertical: 2,
  },
  iconWrapper: {
    width: 34,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  tabLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  tabLabelActive: {
    fontWeight: '800',
  },
  activeIndicatorBar: {
    width: 34,
    height: 3,
    borderRadius: 2,
    marginTop: 4,
  },
  activeIndicatorSpacer: {
    width: 34,
    height: 3,
    marginTop: 4,
  },
});
