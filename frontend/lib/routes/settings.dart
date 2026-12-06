import 'package:collection/collection.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sprout/api/api.dart';
import 'package:sprout/auth/auth_provider.dart';
import 'package:sprout/auth/biometric_provider.dart';
import 'package:sprout/config/config_provider.dart';
import 'package:sprout/config/widgets/settings_section.dart';
import 'package:sprout/config/widgets/tiles/action_tile.dart';
import 'package:sprout/config/widgets/tiles/switch_tile.dart';
import 'package:sprout/notification/notification_provider.dart';
import 'package:sprout/provider/provider_provider.dart';
import 'package:sprout/provider/widgets/provider_icon.dart';
import 'package:sprout/routes/util/main_route_wrapper.dart';
import 'package:sprout/shared/dialog/edit_dialog.dart';
import 'package:sprout/shared/models/extensions/string_extensions.dart';
import 'package:sprout/shared/providers/sse_provider.dart';
import 'package:sprout/shared/providers/widget_provider.dart';
import 'package:sprout/theme/widgets/theme_picker.dart';
import 'package:sprout/user/models/extensions/user_config_extensions.dart';
import 'package:sprout/user/user_config_provider.dart';
import 'package:sprout/user/widgets/api_key_setting.dart';
import 'package:sprout/user/widgets/user_avatar.dart';
import 'package:url_launcher/url_launcher.dart';

/// A page that allows customization of Sprout
class SettingsPage extends ConsumerWidget {
  /// If enabled, only shows settings that can be set on setup
  final bool onlyShowSetup;

  /// Called whenever a configuration value is successfully changed
  final VoidCallback? onConfigChanged;

  /// Called whenever a configuration change fails
  final void Function(dynamic error)? onConfigFailure;

  const SettingsPage(
      {super.key,
      this.onlyShowSetup = false,
      this.onConfigChanged,
      this.onConfigFailure});

  /// Central function to handle config updates
  Future<void> _update(
      WidgetRef ref, UserConfig Function(UserConfig) callback) async {
    try {
      await ref.read(userConfigProvider.notifier).updateConfig(callback);
      ref.invalidate(providerConfigProvider);
      onConfigChanged?.call();
    } catch (e) {
      if (onConfigFailure == null) {
        ref.read(notificationsProvider.notifier).openWithAPIException(e);
      } else {
        onConfigFailure?.call(e);
      }
    }
  }

  /// Opens a new webpage to the documentation
  static Future<void> openDocumentation() async {
    await launchUrl(Uri.parse("https://docs.sprout.croudebush.net"));
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final config = ref.watch(secureConfigProvider).value;
    final user = ref.watch(authProvider).value;
    final userConfig = ref.watch(userConfigProvider).value;
    final sseConnected = ref.watch(sseProvider).isConnected;
    final unsecureConfig = ref.watch(unsecureConfigProvider).value;
    final packageInfo = ref.watch(packageInfoProvider).value;
    final providers = ref.watch(providerConfigProvider).value;
    final backendUrl =
        ref.watch(secureConfigApiProvider).value?.apiClient.basePath;
    final simpleFinConfig = providers
        ?.firstWhereOrNull((x) => x.dbType == ProviderTypeEnum.simpleFin);
    final coinbaseConfig = providers
        ?.firstWhereOrNull((x) => x.dbType == ProviderTypeEnum.coinbase);
    final plaidConfig =
        providers?.firstWhereOrNull((x) => x.dbType == ProviderTypeEnum.plaid);

    if (userConfig == null || config == null) {
      return const Center(child: CircularProgressIndicator());
    }

    final userHasEmail =
        user != null && user.email != null && user.email!.isNotEmpty;
    final fullName = [user?.firstName, user?.lastName]
        .whereType<String>()
        .map((name) => name.trim())
        .where((name) => name.isNotEmpty)
        .join(" ");
    final settingElevation = onlyShowSetup ? 0.0 : null;

// Sections, defined by a map for easier modification
    final Map<String, List<Widget>> sectionsMap = {
      "User Profile": [
        ActionSettingTile(
          title: "Username",
          subtitle: user?.username ?? "Unknown",
          icon: Icons.person_outline,
          trailing: const SizedBox.shrink(),
        ),
        if (fullName.isNotEmpty)
          ActionSettingTile(
            title: "Full Name",
            subtitle: fullName,
            icon: UserAvatar(user),
            trailing: const SizedBox.shrink(),
          ),
        ActionSettingTile(
          title: "Email Address",
          subtitle: user?.email ?? "No email set",
          icon: Icons.email_outlined,
          onTap: () => showSproutEditDialog(
            context: context,
            title: "Update Email",
            label: "Email Address",
            currentValue: user?.email,
            icon: Icons.email,
            onSave: (values) async {
              try {
                await ref
                    .read(authProvider.notifier)
                    .updateUser(UpdateUserDto(email: values.first));
              } catch (e) {
                ref
                    .read(notificationsProvider.notifier)
                    .openWithAPIException(e);
                onConfigFailure?.call(e);
              }
            },
          ),
        ),
        if (config.emailEnabled && userHasEmail)
          ActionSettingTile(
            title: "Email Status Frequency",
            subtitle: !userHasEmail
                ? "You must configure an email to set this value"
                : "How often to receive finance updates via email",
            icon: Icons.notifications_active_outlined,
            trailing: DropdownButtonHideUnderline(
              child: DropdownButton<EmailUpdateFrequencyEnum>(
                value: userConfig.emailUpdateFrequency,
                alignment: Alignment.centerRight,
                onChanged: !userHasEmail
                    ? null
                    : (EmailUpdateFrequencyEnum? newValue) {
                        if (newValue != null) {
                          _update(
                              ref,
                              (c) =>
                                  c.copyWith(emailUpdateFrequency: newValue));
                        }
                      },
                items: EmailUpdateFrequencyEnum.values
                    .map((freq) => DropdownMenuItem(
                          value: freq,
                          child: Text(freq.value.toTitleCase),
                        ))
                    .toList(),
              ),
            ),
          ),
        if (config.chatEnabled)
          SwitchSettingTile(
            title: "Enable AI Content",
            subtitle: "If we should display cards/pages related to AI.",
            icon: Icons.auto_awesome,
            value: userConfig.includeAICapabilities,
            onChanged: (val) =>
                _update(ref, (c) => c.copyWith(includeAICapabilities: val)),
          ),
        SwitchSettingTile(
          title: "Enable Budgeting",
          subtitle: "If we should display budgeting features and targets.",
          icon: Icons.pie_chart_rounded,
          value: userConfig.enableBudgeting,
          onChanged: (val) =>
              _update(ref, (c) => c.copyWith(enableBudgeting: val)),
        ),
      ],
      "Appearance": [
        ThemePicker(
          currentStyle: userConfig.themeStyle,
          onThemeChanged: (ThemeStyleEnum style) {
            _update(ref, (c) => c.copyWith(themeStyle: style));
          },
        ),
        ActionSettingTile(
          title: "Display Currency",
          subtitle: "Customize what currency you want to see your finances in",
          icon: Icons.currency_exchange,
          trailing: DropdownButtonHideUnderline(
            child: DropdownButton<CurrencyOptionsEnum>(
              value: userConfig.currency,
              alignment: Alignment.centerRight,
              onChanged: (CurrencyOptionsEnum? newValue) {
                if (newValue != null) {
                  _update(ref, (c) => c.copyWith(currency: newValue));
                }
              },
              items: CurrencyOptionsEnum.values
                  .map((style) => DropdownMenuItem(
                      value: style,
                      child: Text(
                          "${NumberFormat.simpleCurrency(name: style.toString()).currencySymbol} - ${style.value}")))
                  .toList(),
            ),
          ),
        ),
      ],
      "Privacy & Security": [
        if (!onlyShowSetup)
          SwitchSettingTile(
            title: "Private Mode",
            subtitle: "Hide balances across the app",
            icon: Icons.visibility_off_outlined,
            value: userConfig.privateMode,
            onChanged: (val) =>
                _update(ref, (c) => c.copyWith(privateMode: val)),
          ),
        if (!kIsWeb)
          SwitchSettingTile(
            title: "Allow Widgets",
            subtitle: "Enable home screen widgets to access account data",
            icon: Icons.widgets_outlined,
            value: userConfig.allowWidgets,
            onChanged: (val) async {
              await _update(ref, (c) => c.copyWith(allowWidgets: val));
              await ref.read(widgetSyncProvider.notifier).updateData();
            },
          ),
        if (!kIsWeb && !onlyShowSetup)
          SwitchSettingTile(
            title: "Biometric Lock",
            subtitle: "Require fingerprint to open Sprout",
            icon: Icons.fingerprint,
            value: userConfig.secureMode,
            onChanged: (val) async {
              try {
                await ref
                    .read(biometricsProvider.notifier)
                    .toggleSecureMode(val);
                onConfigChanged?.call();
              } catch (e) {
                ref
                    .read(notificationsProvider.notifier)
                    .openWithAPIException(e);
                onConfigFailure?.call(e);
              }
            },
          ),
        if (!onlyShowSetup) const ApiKeySetting(),
      ],
      "Integrations": [
        if (simpleFinConfig != null)
          ActionSettingTile(
            title: "SimpleFIN Token",
            subtitle: userConfig.simpleFinToken?.isNotEmpty == true
                ? "Token Set"
                : "Configure Token",
            icon: FinanceProviderIcon(
              simpleFinConfig,
              size: 32,
            ),
            onTap: () => showSproutEditDialog(
              context: context,
              title: "Update SimpleFIN Token",
              label: "SimpleFIN API Token",
              currentValue: userConfig.simpleFinToken,
              icon: Icons.key,
              obscureText: true,
              description:
                  "Enter your new token below. This will be encrypted and stored securely.",
              onSave: (values) =>
                  _update(ref, (c) => c.copyWith(simpleFinToken: values.first)),
            ),
          ),
        if (coinbaseConfig != null)
          ActionSettingTile(
            title: "Coinbase API Key",
            subtitle: (userConfig.coinbaseApiKey?.isNotEmpty == true &&
                    userConfig.coinbaseApiKeyName?.isNotEmpty == true)
                ? "Key Configured"
                : "Configure Key",
            icon: FinanceProviderIcon(coinbaseConfig, size: 32),
            onTap: () => showSproutEditDialog(
              context: context,
              title: "Update Coinbase API Credentials",
              description: "Enter your Coinbase API Key Name and Secret below.",
              fields: [
                EditDialogField(
                  label: "Key Name",
                  currentValue: userConfig.coinbaseApiKeyName,
                  icon: Icons.badge_outlined,
                ),
                EditDialogField(
                  label: "Key Secret",
                  currentValue: userConfig.coinbaseApiKey,
                  icon: Icons.key,
                  obscureText: true,
                ),
              ],
              onSave: (values) => _update(
                ref,
                (c) => c.copyWith(
                  coinbaseApiKeyName: values[0],
                  coinbaseApiKey: values[1],
                ),
              ),
            ),
          ),
        if (plaidConfig != null &&
            plaidConfig.credentialsMode == ProviderCredentialsModeEnum.user)
          ActionSettingTile(
            title: "Plaid API Credentials",
            subtitle: userConfig.plaidClientId?.isNotEmpty == true &&
                    userConfig.plaidSecret?.isNotEmpty == true
                ? "Credentials Configured"
                : "Configure Credentials",
            icon: FinanceProviderIcon(plaidConfig, size: 32),
            onTap: () => showSproutEditDialog(
              context: context,
              title: "Update Plaid API Credentials",
              description:
                  "Enter your Plaid Client ID and Secret. Both values are encrypted and stored securely.",
              fields: [
                EditDialogField(
                  label: "Client ID",
                  currentValue: userConfig.plaidClientId,
                  icon: Icons.badge_outlined,
                ),
                EditDialogField(
                  label: "Client Secret",
                  currentValue: userConfig.plaidSecret,
                  icon: Icons.key,
                  obscureText: true,
                ),
              ],
              onSave: (values) => _update(
                ref,
                (c) => c.copyWith(
                  plaidClientId: values[0],
                  plaidSecret: values[1],
                ),
              ),
            ),
          ),
      ],
      "System Details": [
        if (!onlyShowSetup) ...[
          ActionSettingTile(
            title: "Real-time Connection",
            subtitle: sseConnected ? "Connected" : "Disconnected",
            icon: Icons.sync,
            trailing: Padding(
              padding: const EdgeInsets.only(right: 14),
              child: Icon(Icons.circle,
                  color: sseConnected ? Colors.green : Colors.red, size: 12),
            ),
          ),
          ActionSettingTile(
            title: "Sprout Documentation",
            subtitle: "Need some help? Get it here",
            icon: Icons.help,
            onTap: () => openDocumentation(),
          ),
          if (user?.admin == true && backendUrl != null && kIsWeb)
            ActionSettingTile(
              title: "Admin Dashboard",
              subtitle: "Open the admin dashboard",
              icon: Icons.admin_panel_settings_outlined,
              onTap: () {
                launchUrl(Uri.parse("$backendUrl/core/admin"));
              },
            ),
          ActionSettingTile(
            title: "Connection Url",
            subtitle: "The server Url",
            icon: Icons.http,
            trailing: Text(backendUrl?.replaceAll("/api", "") ?? "",
                style: theme.textTheme.labelMedium),
          ),
          ActionSettingTile(
            title: "Version",
            icon: Icons.info_outline,
            trailing: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text("Frontend: ${packageInfo?.version ?? ""}",
                    style: theme.textTheme.labelMedium),
                Text("Backend: ${unsecureConfig?.version ?? ""}",
                    style: theme.textTheme.labelMedium),
              ],
            ),
          ),
        ],
      ],
    };

    return SingleChildScrollView(
      padding: const EdgeInsets.only(top: 8),
      child: SproutRouteWrapper(
        child: Column(
          spacing: 16,
          children: sectionsMap.entries
              // Filter out sections where the children list is completely empty
              .where((entry) => entry.value.isNotEmpty)
              .map((entry) => SettingSection(
                    elevation: settingElevation,
                    title: entry.key,
                    children: entry.value,
                  ))
              .toList(),
        ),
      ),
    );
  }
}
