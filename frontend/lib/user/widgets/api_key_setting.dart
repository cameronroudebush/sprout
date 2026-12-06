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
      final status = await api.userControllerGetApiKeyStatus();
      if (!mounted) return;
      setState(() {
        _configured = status ?? false;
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
        onConfigured: () {
          if (mounted) setState(() => _configured = true);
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
  final VoidCallback onConfigured;

  const ApiKeyManagementContent({
    super.key,
    required this.configured,
    required this.onConfigured,
  });

  @override
  ConsumerState<ApiKeyManagementContent> createState() =>
      _ApiKeyManagementContentState();
}

class _ApiKeyManagementContentState
    extends ConsumerState<ApiKeyManagementContent> {
  late bool _configured = widget.configured;
  bool _rotating = false;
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
      spacing: 20,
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
                onPressed: _rotating || isDemoMode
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
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: colors.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 12,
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
      mainAxisAlignment: MainAxisAlignment.center,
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
