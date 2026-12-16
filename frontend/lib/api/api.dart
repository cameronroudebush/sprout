//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

library openapi.api;

import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:collection/collection.dart';
import 'package:http/http.dart';
import 'package:intl/intl.dart';
import 'package:meta/meta.dart';

part 'api_client.dart';
part 'api_helper.dart';
part 'api_exception.dart';
part 'auth/authentication.dart';
part 'auth/api_key_auth.dart';
part 'auth/oauth.dart';
part 'auth/http_basic_auth.dart';
part 'auth/http_bearer_auth.dart';

part 'api/account_api.dart';
part 'api/auth_api.dart';
part 'api/budget_api.dart';
part 'api/cash_flow_api.dart';
part 'api/category_api.dart';
part 'api/chat_api.dart';
part 'api/config_api.dart';
part 'api/core_api.dart';
part 'api/email_api.dart';
part 'api/holding_api.dart';
part 'api/institution_api.dart';
part 'api/net_worth_api.dart';
part 'api/notification_api.dart';
part 'api/provider_api.dart';
part 'api/transaction_api.dart';
part 'api/transaction_rule_api.dart';
part 'api/user_api.dart';
part 'api/user_config_api.dart';
part 'api/webhook_api.dart';

part 'model/api_config.dart';
part 'model/account.dart';
part 'model/account_edit_request.dart';
part 'model/account_merge_dto.dart';
part 'model/account_sub_type_enum.dart';
part 'model/account_type_enum.dart';
part 'model/api_key_settings_dto.dart';
part 'model/api_key_settings_update_dto.dart';
part 'model/budget.dart';
part 'model/budget_history_response_dto.dart';
part 'model/budget_overview_response_dto.dart';
part 'model/cash_flow_comparison_dto.dart';
part 'model/cash_flow_spending.dart';
part 'model/cash_flow_stats.dart';
part 'model/cash_flow_trend_stats.dart';
part 'model/category.dart';
part 'model/category_budget_overview_item.dart';
part 'model/category_stats.dart';
part 'model/chart_range_enum.dart';
part 'model/chat_history.dart';
part 'model/chat_overview.dart';
part 'model/chat_overview_type_enum.dart';
part 'model/chat_request_dto.dart';
part 'model/create_budget_dto.dart';
part 'model/currency_options_enum.dart';
part 'model/daily_spending_calendar_response_dto.dart';
part 'model/daily_spending_item.dart';
part 'model/demo_credentials.dart';
part 'model/email_update_frequency_enum.dart';
part 'model/entity_history.dart';
part 'model/entity_history_data_point.dart';
part 'model/firebase_config_dto.dart';
part 'model/firebase_notification_dto.dart';
part 'model/historical_data_point.dart';
part 'model/holding.dart';
part 'model/institution.dart';
part 'model/institution_icon_type.dart';
part 'model/loan_amortization_series.dart';
part 'model/major_index_timeline_dto.dart';
part 'model/major_index_timeline_point.dart';
part 'model/manual_sync_dto.dart';
part 'model/market_index_dto.dart';
part 'model/mobile_token_exchange_dto.dart';
part 'model/monthly_category_budget_performance.dart';
part 'model/monthly_category_data.dart';
part 'model/monthly_spending_stats.dart';
part 'model/notification.dart';
part 'model/notification_ssedto.dart';
part 'model/plaid_account_dto.dart';
part 'model/plaid_institution_dto.dart';
part 'model/plaid_link_dto.dart';
part 'model/plaid_link_token_dto.dart';
part 'model/plaid_metadata_dto.dart';
part 'model/plaid_provider_controller_cleanup_untracked_item_request.dart';
part 'model/plaid_webhook_controller_migrate_webhook_urls_request.dart';
part 'model/portfolio_summary_dto.dart';
part 'model/provider_config.dart';
part 'model/provider_credentials_mode_enum.dart';
part 'model/provider_sub_type_enum.dart';
part 'model/provider_type_enum.dart';
part 'model/register_device_dto.dart';
part 'model/sse_data.dart';
part 'model/sankey_data.dart';
part 'model/sankey_link.dart';
part 'model/theme_style_enum.dart';
part 'model/tile_config.dart';
part 'model/total_net_worth_dto.dart';
part 'model/total_transactions.dart';
part 'model/transaction.dart';
part 'model/transaction_extra_data.dart';
part 'model/transaction_location.dart';
part 'model/transaction_rule.dart';
part 'model/transaction_subscription.dart';
part 'model/unsecure_app_configuration.dart';
part 'model/update_budget_dto.dart';
part 'model/update_institution_request.dart';
part 'model/update_user_dto.dart';
part 'model/user.dart';
part 'model/user_config.dart';
part 'model/user_creation_request.dart';
part 'model/user_creation_response.dart';
part 'model/user_get_dto.dart';
part 'model/username_password_login_request.dart';
part 'model/zillow_property_dto.dart';
part 'model/zillow_property_result_dto.dart';

/// An [ApiClient] instance that uses the default values obtained from
/// the OpenAPI specification file.
var defaultApiClient = ApiClient();

const _delimiters = {'csv': ',', 'ssv': ' ', 'tsv': '\t', 'pipes': '|'};
const _dateEpochMarker = 'epoch';
const _deepEquality = DeepCollectionEquality();
final _dateFormatter = DateFormat('yyyy-MM-dd');
final _regList = RegExp(r'^List<(.*)>$');
final _regSet = RegExp(r'^Set<(.*)>$');
final _regMap = RegExp(r'^Map<String,(.*)>$');

bool _isEpochMarker(String? pattern) =>
    pattern == _dateEpochMarker || pattern == '/$_dateEpochMarker/';
