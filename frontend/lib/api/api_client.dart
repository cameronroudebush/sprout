//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of openapi.api;

class ApiClient {
  ApiClient({
    this.basePath = 'http://localhost',
    this.authentication,
  });

  final String basePath;
  final Authentication? authentication;

  var _client = Client();
  final _defaultHeaderMap = <String, String>{};

  /// Returns the current HTTP [Client] instance to use in this class.
  ///
  /// The return value is guaranteed to never be null.
  Client get client => _client;

  /// Requests to use a new HTTP [Client] in this class.
  set client(Client newClient) {
    _client = newClient;
  }

  Map<String, String> get defaultHeaderMap => _defaultHeaderMap;

  void addDefaultHeader(String key, String value) {
    _defaultHeaderMap[key] = value;
  }

  // We don't use a Map<String, String> for queryParams.
  // If collectionFormat is 'multi', a key might appear multiple times.
  Future<Response> invokeAPI(
    String path,
    String method,
    List<QueryParam> queryParams,
    Object? body,
    Map<String, String> headerParams,
    Map<String, String> formParams,
    String? contentType,
  ) async {
    await authentication?.applyToParams(queryParams, headerParams);

    headerParams.addAll(_defaultHeaderMap);
    if (contentType != null) {
      headerParams['Content-Type'] = contentType;
    }

    final urlEncodedQueryParams = queryParams.map((param) => '$param');
    final queryString = urlEncodedQueryParams.isNotEmpty
        ? '?${urlEncodedQueryParams.join('&')}'
        : '';
    final uri = Uri.parse('$basePath$path$queryString');

    try {
      // Special case for uploading a single file which isn't a 'multipart/form-data'.
      if (body is MultipartFile &&
          (contentType == null ||
              !contentType.toLowerCase().startsWith('multipart/form-data'))) {
        final request = StreamedRequest(method, uri);
        request.headers.addAll(headerParams);
        request.contentLength = body.length;
        body.finalize().listen(
              request.sink.add,
              onDone: request.sink.close,
              // ignore: avoid_types_on_closure_parameters
              onError: (Object error, StackTrace trace) => request.sink.close(),
              cancelOnError: true,
            );
        final response = await _client.send(request);
        return Response.fromStream(response);
      }

      if (body is MultipartRequest) {
        final request = MultipartRequest(method, uri);
        request.fields.addAll(body.fields);
        request.files.addAll(body.files);
        request.headers.addAll(body.headers);
        request.headers.addAll(headerParams);
        final response = await _client.send(request);
        return Response.fromStream(response);
      }

      final msgBody = contentType == 'application/x-www-form-urlencoded'
          ? formParams
          : await serializeAsync(body);
      final nullableHeaderParams = headerParams.isEmpty ? null : headerParams;

      switch (method) {
        case 'POST':
          return await _client.post(
            uri,
            headers: nullableHeaderParams,
            body: msgBody,
          );
        case 'PUT':
          return await _client.put(
            uri,
            headers: nullableHeaderParams,
            body: msgBody,
          );
        case 'DELETE':
          return await _client.delete(
            uri,
            headers: nullableHeaderParams,
            body: msgBody,
          );
        case 'PATCH':
          return await _client.patch(
            uri,
            headers: nullableHeaderParams,
            body: msgBody,
          );
        case 'HEAD':
          return await _client.head(
            uri,
            headers: nullableHeaderParams,
          );
        case 'GET':
          return await _client.get(
            uri,
            headers: nullableHeaderParams,
          );
      }
    } on SocketException catch (error, trace) {
      throw ApiException.withInner(
        HttpStatus.badRequest,
        'Socket operation failed: $method $path',
        error,
        trace,
      );
    } on TlsException catch (error, trace) {
      throw ApiException.withInner(
        HttpStatus.badRequest,
        'TLS/SSL communication failed: $method $path',
        error,
        trace,
      );
    } on IOException catch (error, trace) {
      throw ApiException.withInner(
        HttpStatus.badRequest,
        'I/O operation failed: $method $path',
        error,
        trace,
      );
    } on ClientException catch (error, trace) {
      throw ApiException.withInner(
        HttpStatus.badRequest,
        'HTTP connection failed: $method $path',
        error,
        trace,
      );
    } on Exception catch (error, trace) {
      throw ApiException.withInner(
        HttpStatus.badRequest,
        'Exception occurred: $method $path',
        error,
        trace,
      );
    }

    throw ApiException(
      HttpStatus.badRequest,
      'Invalid HTTP operation: $method $path',
    );
  }

  Future<dynamic> deserializeAsync(
    String value,
    String targetType, {
    bool growable = false,
  }) async =>
      // ignore: deprecated_member_use_from_same_package
      deserialize(value, targetType, growable: growable);

  @Deprecated(
      'Scheduled for removal in OpenAPI Generator 6.x. Use deserializeAsync() instead.')
  dynamic deserialize(
    String value,
    String targetType, {
    bool growable = false,
  }) {
    // Remove all spaces. Necessary for regular expressions as well.
    targetType =
        targetType.replaceAll(' ', ''); // ignore: parameter_assignments

    // If the expected target type is String, nothing to do...
    return targetType == 'String'
        ? value
        : fromJson(json.decode(value), targetType, growable: growable);
  }

  // ignore: deprecated_member_use_from_same_package
  Future<String> serializeAsync(Object? value) async => serialize(value);

  @Deprecated(
      'Scheduled for removal in OpenAPI Generator 6.x. Use serializeAsync() instead.')
  String serialize(Object? value) => value == null ? '' : json.encode(value);

  /// Returns a native instance of an OpenAPI class matching the [specified type][targetType].
  static dynamic fromJson(
    dynamic value,
    String targetType, {
    bool growable = false,
  }) {
    try {
      switch (targetType) {
        case 'String':
          return value is String ? value : value.toString();
        case 'int':
          return value is int ? value : int.parse('$value');
        case 'double':
          return value is double ? value : double.parse('$value');
        case 'bool':
          if (value is bool) {
            return value;
          }
          final valueString = '$value'.toLowerCase();
          return valueString == 'true' || valueString == '1';
        case 'DateTime':
          return value is DateTime ? value : DateTime.tryParse(value);
        case 'APIConfig':
          return APIConfig.fromJson(value);
        case 'Account':
          return Account.fromJson(value);
        case 'AccountEditRequest':
          return AccountEditRequest.fromJson(value);
        case 'AccountMergeDTO':
          return AccountMergeDTO.fromJson(value);
        case 'AccountSubTypeEnum':
          return AccountSubTypeEnumTypeTransformer().decode(value);
        case 'AccountTypeEnum':
          return AccountTypeEnumTypeTransformer().decode(value);
        case 'ApiKeySettingsDTO':
          return ApiKeySettingsDTO.fromJson(value);
        case 'ApiKeySettingsUpdateDTO':
          return ApiKeySettingsUpdateDTO.fromJson(value);
        case 'Budget':
          return Budget.fromJson(value);
        case 'BudgetHistoryResponseDto':
          return BudgetHistoryResponseDto.fromJson(value);
        case 'BudgetOverviewResponseDto':
          return BudgetOverviewResponseDto.fromJson(value);
        case 'CashFlowComparisonDTO':
          return CashFlowComparisonDTO.fromJson(value);
        case 'CashFlowSpending':
          return CashFlowSpending.fromJson(value);
        case 'CashFlowStats':
          return CashFlowStats.fromJson(value);
        case 'CashFlowTrendStats':
          return CashFlowTrendStats.fromJson(value);
        case 'Category':
          return Category.fromJson(value);
        case 'CategoryBudgetOverviewItem':
          return CategoryBudgetOverviewItem.fromJson(value);
        case 'CategoryStats':
          return CategoryStats.fromJson(value);
        case 'ChartRangeEnum':
          return ChartRangeEnumTypeTransformer().decode(value);
        case 'ChatHistory':
          return ChatHistory.fromJson(value);
        case 'ChatOverview':
          return ChatOverview.fromJson(value);
        case 'ChatOverviewTypeEnum':
          return ChatOverviewTypeEnumTypeTransformer().decode(value);
        case 'ChatRequestDTO':
          return ChatRequestDTO.fromJson(value);
        case 'CreateBudgetDto':
          return CreateBudgetDto.fromJson(value);
        case 'CurrencyOptionsEnum':
          return CurrencyOptionsEnumTypeTransformer().decode(value);
        case 'DailySpendingCalendarResponseDTO':
          return DailySpendingCalendarResponseDTO.fromJson(value);
        case 'DailySpendingItem':
          return DailySpendingItem.fromJson(value);
        case 'DemoCredentials':
          return DemoCredentials.fromJson(value);
        case 'EmailUpdateFrequencyEnum':
          return EmailUpdateFrequencyEnumTypeTransformer().decode(value);
        case 'EntityHistory':
          return EntityHistory.fromJson(value);
        case 'EntityHistoryDataPoint':
          return EntityHistoryDataPoint.fromJson(value);
        case 'FirebaseConfigDTO':
          return FirebaseConfigDTO.fromJson(value);
        case 'FirebaseNotificationDTO':
          return FirebaseNotificationDTO.fromJson(value);
        case 'HistoricalDataPoint':
          return HistoricalDataPoint.fromJson(value);
        case 'Holding':
          return Holding.fromJson(value);
        case 'Institution':
          return Institution.fromJson(value);
        case 'InstitutionIconType':
          return InstitutionIconTypeTypeTransformer().decode(value);
        case 'LoanAmortizationSeries':
          return LoanAmortizationSeries.fromJson(value);
        case 'MajorIndexTimelineDto':
          return MajorIndexTimelineDto.fromJson(value);
        case 'MajorIndexTimelinePoint':
          return MajorIndexTimelinePoint.fromJson(value);
        case 'ManualSyncDto':
          return ManualSyncDto.fromJson(value);
        case 'MarketIndexDto':
          return MarketIndexDto.fromJson(value);
        case 'MobileTokenExchangeDto':
          return MobileTokenExchangeDto.fromJson(value);
        case 'MonthlyCategoryBudgetPerformance':
          return MonthlyCategoryBudgetPerformance.fromJson(value);
        case 'MonthlyCategoryData':
          return MonthlyCategoryData.fromJson(value);
        case 'MonthlySpendingStats':
          return MonthlySpendingStats.fromJson(value);
        case 'Notification':
          return Notification.fromJson(value);
        case 'NotificationSSEDTO':
          return NotificationSSEDTO.fromJson(value);
        case 'PlaidAccountDTO':
          return PlaidAccountDTO.fromJson(value);
        case 'PlaidInstitutionDTO':
          return PlaidInstitutionDTO.fromJson(value);
        case 'PlaidLinkDTO':
          return PlaidLinkDTO.fromJson(value);
        case 'PlaidLinkTokenDTO':
          return PlaidLinkTokenDTO.fromJson(value);
        case 'PlaidMetadataDTO':
          return PlaidMetadataDTO.fromJson(value);
        case 'PlaidProviderControllerCleanupUntrackedItemRequest':
          return PlaidProviderControllerCleanupUntrackedItemRequest.fromJson(
              value);
        case 'PlaidWebhookControllerMigrateWebhookUrlsRequest':
          return PlaidWebhookControllerMigrateWebhookUrlsRequest.fromJson(
              value);
        case 'PortfolioSummaryDto':
          return PortfolioSummaryDto.fromJson(value);
        case 'ProviderConfig':
          return ProviderConfig.fromJson(value);
        case 'ProviderCredentialsModeEnum':
          return ProviderCredentialsModeEnumTypeTransformer().decode(value);
        case 'ProviderSubTypeEnum':
          return ProviderSubTypeEnumTypeTransformer().decode(value);
        case 'ProviderTypeEnum':
          return ProviderTypeEnumTypeTransformer().decode(value);
        case 'RegisterDeviceDto':
          return RegisterDeviceDto.fromJson(value);
        case 'SSEData':
          return SSEData.fromJson(value);
        case 'SankeyData':
          return SankeyData.fromJson(value);
        case 'SankeyLink':
          return SankeyLink.fromJson(value);
        case 'ThemeStyleEnum':
          return ThemeStyleEnumTypeTransformer().decode(value);
        case 'TileConfig':
          return TileConfig.fromJson(value);
        case 'TotalNetWorthDTO':
          return TotalNetWorthDTO.fromJson(value);
        case 'TotalTransactions':
          return TotalTransactions.fromJson(value);
        case 'Transaction':
          return Transaction.fromJson(value);
        case 'TransactionExtraData':
          return TransactionExtraData.fromJson(value);
        case 'TransactionLocation':
          return TransactionLocation.fromJson(value);
        case 'TransactionRule':
          return TransactionRule.fromJson(value);
        case 'TransactionSubscription':
          return TransactionSubscription.fromJson(value);
        case 'UnsecureAppConfiguration':
          return UnsecureAppConfiguration.fromJson(value);
        case 'UpdateBudgetDto':
          return UpdateBudgetDto.fromJson(value);
        case 'UpdateInstitutionRequest':
          return UpdateInstitutionRequest.fromJson(value);
        case 'UpdateUserDto':
          return UpdateUserDto.fromJson(value);
        case 'User':
          return User.fromJson(value);
        case 'UserConfig':
          return UserConfig.fromJson(value);
        case 'UserCreationRequest':
          return UserCreationRequest.fromJson(value);
        case 'UserCreationResponse':
          return UserCreationResponse.fromJson(value);
        case 'UserGetDTO':
          return UserGetDTO.fromJson(value);
        case 'UsernamePasswordLoginRequest':
          return UsernamePasswordLoginRequest.fromJson(value);
        case 'ZillowPropertyDTO':
          return ZillowPropertyDTO.fromJson(value);
        case 'ZillowPropertyResultDto':
          return ZillowPropertyResultDto.fromJson(value);
        default:
          dynamic match;
          if (value is List &&
              (match = _regList.firstMatch(targetType)?.group(1)) != null) {
            return value
                .map<dynamic>((dynamic v) => fromJson(
                      v,
                      match,
                      growable: growable,
                    ))
                .toList(growable: growable);
          }
          if (value is Set &&
              (match = _regSet.firstMatch(targetType)?.group(1)) != null) {
            return value
                .map<dynamic>((dynamic v) => fromJson(
                      v,
                      match,
                      growable: growable,
                    ))
                .toSet();
          }
          if (value is Map &&
              (match = _regMap.firstMatch(targetType)?.group(1)) != null) {
            return Map<String, dynamic>.fromIterables(
              value.keys.cast<String>(),
              value.values.map<dynamic>((dynamic v) => fromJson(
                    v,
                    match,
                    growable: growable,
                  )),
            );
          }
      }
    } on Exception catch (error, trace) {
      throw ApiException.withInner(
        HttpStatus.internalServerError,
        'Exception during deserialization.',
        error,
        trace,
      );
    }
    throw ApiException(
      HttpStatus.internalServerError,
      'Could not find a suitable class for deserialization',
    );
  }
}

/// Primarily intended for use in an isolate.
class DeserializationMessage {
  const DeserializationMessage({
    required this.json,
    required this.targetType,
    this.growable = false,
  });

  /// The JSON value to deserialize.
  final String json;

  /// Target type to deserialize to.
  final String targetType;

  /// Whether to make deserialized lists or maps growable.
  final bool growable;
}

/// Primarily intended for use in an isolate.
Future<dynamic> decodeAsync(DeserializationMessage message) async {
  // Remove all spaces. Necessary for regular expressions as well.
  final targetType = message.targetType.replaceAll(' ', '');

  // If the expected target type is String, nothing to do...
  return targetType == 'String' ? message.json : json.decode(message.json);
}

/// Primarily intended for use in an isolate.
Future<dynamic> deserializeAsync(DeserializationMessage message) async {
  // Remove all spaces. Necessary for regular expressions as well.
  final targetType = message.targetType.replaceAll(' ', '');

  // If the expected target type is String, nothing to do...
  return targetType == 'String'
      ? message.json
      : ApiClient.fromJson(
          json.decode(message.json),
          targetType,
          growable: message.growable,
        );
}

/// Primarily intended for use in an isolate.
Future<String> serializeAsync(Object? value) async =>
    value == null ? '' : json.encode(value);
