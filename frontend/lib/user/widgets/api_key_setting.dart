import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sprout/api/api.dart';
import 'package:sprout/config/config_provider.dart';
import 'package:sprout/config/widgets/tiles/action_tile.dart';
import 'package:sprout/notification/notification_provider.dart';
import 'package:sprout/routes/util/navigation_provider.dart';
import 'package:sprout/shared/dialog/base_dialog.dart';
import 'package:sprout/shared/dialog/edit_dialog.dart';
import 'package:sprout/user/user_provider.dart';

/// A clickable settings row for checking and managing the user's API key.
class ApiKeySetting extends ConsumerStatefulWidget {
  const ApiKeySetting({super.key});

  @override
  ConsumerState<ApiKeySetting> createState() => _ApiKeySettingState();
}

class _ApiKeySettingState extends ConsumerState<ApiKeySetting> {
  bool? _configured;
  bool _readOnly = true;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _loadStatus();
  }

  Future<void> _loadStatus() async {
    if (!_loading) setState(() => _loading = true);
    try {
      final api = await ref.read(userApiProvider.future);
      final settings = await api.userControllerGetApiKeyStatus();
      if (!mounted) return;
      setState(() {
        _configured = settings?.configured ?? false;
        _readOnly = settings?.readOnly ?? true;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() => _loading = false);
      ref.read(notificationsProvider.notifier).openWithAPIException(error);
    }
  }

  Future<void> _openDialog() async {
    if (_loading) return;
    if (_configured == null) {
      await _loadStatus();
      return;
    }
    showSproutEditDialog(
      context: context,
      title: 'API Key',
      customContent: ApiKeyManagementContent(
        configured: _configured == true,
        readOnly: _readOnly,
        onConfigured: () {
          if (mounted) setState(() => _configured = true);
        },
        onAccessUpdated: (readOnly) {
          if (mounted) setState(() => _readOnly = readOnly);
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final subtitle = _loading
        ? 'Checking API key status...'
        : _configured == null
            ? 'Status unavailable · tap to retry'
            : _configured == true
                ? 'Configured · tap to manage'
                : 'Not configured · tap to set up';

    return ActionSettingTile(
      title: 'API Key',
      subtitle: subtitle,
      icon: Icons.key_outlined,
      onTap: _openDialog,
    );
  }
}

/// Content for generating, rotating, copying, and learning how to use an API key.
class ApiKeyManagementContent extends ConsumerStatefulWidget {
  final bool configured;
  final bool readOnly;
  final VoidCallback onConfigured;
  final ValueChanged<bool> onAccessUpdated;

  const ApiKeyManagementContent({
    super.key,
    required this.configured,
    required this.readOnly,
    required this.onConfigured,
    required this.onAccessUpdated,
  });

  @override
  ConsumerState<ApiKeyManagementContent> createState() =>
      _ApiKeyManagementContentState();
}

class _ApiKeyManagementContentState
    extends ConsumerState<ApiKeyManagementContent> {
  late bool _configured = widget.configured;
  late bool _readOnly = widget.readOnly;
  bool _rotating = false;
  bool _updatingAccess = false;
  String? _apiKey;
  String _successTitle = 'API key created';

  Future<void> _confirmRotation() async {
    final confirmed = await showSproutPopup<bool>(
      context: context,
      builder: (dialogContext) => SproutBaseDialogWidget(
        'Replace current API key?',
        showSubmitButton: true,
        submitButtonText: 'Replace key',
        onSubmitClick: () => Navigator.of(dialogContext).pop(true),
        child: const Text(
          'Your current key will stop working immediately. Any scripts or integrations using it will need the new key.',
        ),
      ),
    );
    if (confirmed == true) await _rotateKey();
  }

  Future<void> _rotateKey() async {
    final replacingKey = _configured;
    setState(() => _rotating = true);
    try {
      final api = await ref.read(userApiProvider.future);
      final response = await api.userControllerRotateApiKey();
      if (!mounted) return;
      if (ref.read(currentRouteProvider) != '/settings') {
        setState(() {
          _apiKey = null;
          _rotating = false;
        });
        return;
      }
      if (response == null) throw StateError('API returned no API key.');
      setState(() {
        _apiKey = response;
        _configured = true;
        _rotating = false;
        _successTitle = replacingKey ? 'API key rotated' : 'API key created';
      });
      widget.onConfigured();
    } catch (error) {
      if (!mounted) return;
      setState(() => _rotating = false);
      ref.read(notificationsProvider.notifier).openWithAPIException(error);
    }
  }

  Future<void> _updateAccess(bool readOnly) async {
    if (readOnly == _readOnly) return;
    setState(() => _updatingAccess = true);
    try {
      final api = await ref.read(userApiProvider.future);
      final settings = await api.userControllerUpdateApiKeyAccess(
        ApiKeySettingsUpdateDTO(readOnly: readOnly),
      );
      if (!mounted) return;
      if (settings == null) {
        throw StateError('API returned no API key settings.');
      }
      setState(() {
        _readOnly = settings.readOnly;
        _updatingAccess = false;
      });
      widget.onAccessUpdated(settings.readOnly);
    } catch (error) {
      if (!mounted) return;
      setState(() => _updatingAccess = false);
      ref.read(notificationsProvider.notifier).openWithAPIException(error);
    }
  }

  Future<void> _copyKey() async {
    final apiKey = _apiKey;
    if (apiKey == null) return;
    await Clipboard.setData(ClipboardData(text: apiKey));
    if (!mounted) return;
    ref.read(notificationsProvider.notifier).openFrontendOnly(
          'API key copied to clipboard',
          type: NotificationTypeEnum.success,
        );
  }

  @override
  Widget build(BuildContext context) {
    ref.listen(currentRouteProvider, (previous, next) {
      if (next != '/settings') {
        final dialogRoute = ModalRoute.of(context);
        if (dialogRoute != null && dialogRoute.isActive) {
          Navigator.of(context).removeRoute(dialogRoute);
        }
      }
    });
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final isDemoMode = ref.watch(unsecureConfigProvider.notifier).isDemoMode();
    final showingNewKey = _apiKey != null;

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 16,
      children: [
        if (showingNewKey)
          Row(
            spacing: 12,
            children: [
              Icon(Icons.check_circle, color: colors.primary),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  spacing: 4,
                  children: [
                    Text(_successTitle, style: theme.textTheme.titleMedium),
                    Text(
                      'You will not be able to view it again. Keep it private. Anyone with this can access your data.',
                      style: theme.textTheme.bodySmall
                          ?.copyWith(color: colors.onSurfaceVariant),
                    ),
                  ],
                ),
              ),
            ],
          ),
        if (showingNewKey)
          _buildNewKeyPanel(theme)
        else ...[
          _buildInstructions(theme),
          _buildAccessDropdown(theme, isDemoMode),
          _buildStatus(theme),
        ],
        Row(
          mainAxisAlignment: MainAxisAlignment.end,
          spacing: 8,
          children: [
            if (showingNewKey)
              FilledButton(
                onPressed: () => Navigator.pop(context),
                child: const Text('Done'),
              )
            else ...[
              FilledButton.icon(
                onPressed: _rotating || _updatingAccess || isDemoMode
                    ? null
                    : _configured
                        ? _confirmRotation
                        : _rotateKey,
                icon: _rotating
                    ? const SizedBox.square(
                        dimension: 18,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : Icon(_configured ? Icons.refresh : Icons.add),
                label: Text(
                  _configured ? 'Rotate API key' : 'Create API key',
                ),
              ),
            ],
          ],
        ),
      ],
    );
  }

  Widget _buildAccessDropdown(ThemeData theme, bool isDemoMode) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 2,
      children: [
        Row(
          spacing: 12,
          children: [
            Expanded(
              child: Text('API key access', style: theme.textTheme.titleSmall),
            ),
            SizedBox(
              width: 190,
              child: InputDecorator(
                decoration: InputDecoration(
                  isDense: true,
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(8),
                  ),
                  contentPadding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 10,
                  ),
                ),
                child: DropdownButtonHideUnderline(
                  child: DropdownButton<bool>(
                    value: _readOnly,
                    isDense: true,
                    isExpanded: true,
                    items: const [
                      DropdownMenuItem(value: true, child: Text('Read-only')),
                      DropdownMenuItem(
                          value: false, child: Text('Write access')),
                    ],
                    onChanged: _updatingAccess || _rotating || isDemoMode
                        ? null
                        : (readOnly) {
                            if (readOnly != null) {
                              _updateAccess(readOnly);
                            }
                          },
                  ),
                ),
              ),
            ),
          ],
        ),
        Padding(
          padding: const EdgeInsets.only(left: 12, right: 12),
          child: Text(
            _readOnly
                ? 'Can view data, but cannot update records or trigger provider syncs.'
                : 'Can update records and trigger provider syncs.',
            style: theme.textTheme.bodySmall
                ?.copyWith(color: theme.colorScheme.onSurfaceVariant),
          ),
        ),
      ],
    );
  }

  Widget _buildNewKeyPanel(ThemeData theme) {
    final colors = theme.colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 16,
      children: [
        Container(
          width: double.infinity,
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          decoration: BoxDecoration(
            color: colors.surface,
            borderRadius: BorderRadius.circular(8),
          ),
          child: SelectableText(
            _apiKey!,
            style: theme.textTheme.bodyMedium?.copyWith(
              fontFamily: 'monospace',
            ),
          ),
        ),
        FilledButton.icon(
          onPressed: _copyKey,
          icon: const Icon(Icons.copy),
          label: const Text('Copy API key'),
        ),
      ],
    );
  }

  Widget _buildInstructions(ThemeData theme) {
    final colors = theme.colorScheme;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: colors.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 8,
        children: [
          Text(
            'To use an API Key, add it to the X-API-Key header on each request:',
            style: theme.textTheme.bodyMedium,
          ),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            decoration: BoxDecoration(
              color: colors.surface,
              borderRadius: BorderRadius.circular(8),
            ),
            child: SelectableText(
              'X-API-Key: <your-api-key>',
              style: theme.textTheme.bodyMedium?.copyWith(
                fontFamily: 'monospace',
              ),
            ),
          ),
          Text(
            'Keep it private. Anyone with this key can access your Sprout data.',
            style: theme.textTheme.bodyMedium
                ?.copyWith(color: colors.onSurfaceVariant),
          ),
        ],
      ),
    );
  }

  Widget _buildStatus(ThemeData theme) {
    final colors = theme.colorScheme;
    return Row(
      spacing: 10,
      mainAxisAlignment: MainAxisAlignment.start,
      children: [
        Icon(_configured ? Icons.check_circle : Icons.cancel,
            color: _configured ? colors.primary : colors.error),
        Flexible(
            child: Text(
                _configured
                    ? 'An API key is active. Rotate it below. All previous uses of this key will need replaced.'
                    : 'No API key is active. Create one below.',
                style: theme.textTheme.bodyMedium)),
      ],
    );
  }
}
