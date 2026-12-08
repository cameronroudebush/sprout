//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of openapi.api;

class Account {
  /// Returns a new [Account] instance.
  Account({
    required this.id,
    required this.provider,
    this.limit,
    required this.type,
    this.subType,
    this.interestRate,
    this.isArchived = false,
    required this.balance,
    required this.name,
    required this.institution,
    this.extra,
  });

  String id;

  ProviderTypeEnum provider;

  /// The credit or borrowing limit for this account, when provided by the institution.
  num? limit;

  /// The type of this account to better separate it from the others.
  AccountTypeEnum type;

  /// The subtype of this account. For example, a depository could be a checking account, savings account, or HYSA.
  ///
  /// Please note: This property should have been non-nullable! Since the specification file
  /// does not include a default value (using the "default:" property), however, the generated
  /// source code must fall back to having a nullable type.
  /// Consider adding a "default:" property in the specification file to hide this note.
  ///
  AccountSubTypeEnum? subType;

  /// An interest rate if this is a loan type account.
  num? interestRate;

  /// Indicates if this account is archived / no longer present upstream
  bool isArchived;

  /// The numeric value converted to the user's preferred currency format. This overrides the original balance property.
  num balance;

  String name;

  /// The institution associated to this account
  Institution institution;

  /// Any extra data that we want to store as JSON
  ///
  /// Please note: This property should have been non-nullable! Since the specification file
  /// does not include a default value (using the "default:" property), however, the generated
  /// source code must fall back to having a nullable type.
  /// Consider adding a "default:" property in the specification file to hide this note.
  ///
  Object? extra;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is Account &&
          other.id == id &&
          other.provider == provider &&
          other.limit == limit &&
          other.type == type &&
          other.subType == subType &&
          other.interestRate == interestRate &&
          other.isArchived == isArchived &&
          other.balance == balance &&
          other.name == name &&
          other.institution == institution &&
          other.extra == extra;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (id.hashCode) +
      (provider.hashCode) +
      (limit == null ? 0 : limit!.hashCode) +
      (type.hashCode) +
      (subType == null ? 0 : subType!.hashCode) +
      (interestRate == null ? 0 : interestRate!.hashCode) +
      (isArchived.hashCode) +
      (balance.hashCode) +
      (name.hashCode) +
      (institution.hashCode) +
      (extra == null ? 0 : extra!.hashCode);

  @override
  String toString() =>
      'Account[id=$id, provider=$provider, limit=$limit, type=$type, subType=$subType, interestRate=$interestRate, isArchived=$isArchived, balance=$balance, name=$name, institution=$institution, extra=$extra]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'id'] = this.id;
    json[r'provider'] = this.provider;
    if (this.limit != null) {
      json[r'limit'] = this.limit;
    } else {
      json[r'limit'] = null;
    }
    json[r'type'] = this.type;
    if (this.subType != null) {
      json[r'subType'] = this.subType;
    } else {
      json[r'subType'] = null;
    }
    if (this.interestRate != null) {
      json[r'interestRate'] = this.interestRate;
    } else {
      json[r'interestRate'] = null;
    }
    json[r'isArchived'] = this.isArchived;
    json[r'balance'] = this.balance;
    json[r'name'] = this.name;
    json[r'institution'] = this.institution;
    if (this.extra != null) {
      json[r'extra'] = this.extra;
    } else {
      json[r'extra'] = null;
    }
    return json;
  }

  /// Returns a new [Account] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static Account? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'id'),
            'Required key "Account[id]" is missing from JSON.');
        assert(json[r'id'] != null,
            'Required key "Account[id]" has a null value in JSON.');
        assert(json.containsKey(r'provider'),
            'Required key "Account[provider]" is missing from JSON.');
        assert(json[r'provider'] != null,
            'Required key "Account[provider]" has a null value in JSON.');
        assert(json.containsKey(r'type'),
            'Required key "Account[type]" is missing from JSON.');
        assert(json[r'type'] != null,
            'Required key "Account[type]" has a null value in JSON.');
        assert(json.containsKey(r'balance'),
            'Required key "Account[balance]" is missing from JSON.');
        assert(json[r'balance'] != null,
            'Required key "Account[balance]" has a null value in JSON.');
        assert(json.containsKey(r'name'),
            'Required key "Account[name]" is missing from JSON.');
        assert(json[r'name'] != null,
            'Required key "Account[name]" has a null value in JSON.');
        assert(json.containsKey(r'institution'),
            'Required key "Account[institution]" is missing from JSON.');
        assert(json[r'institution'] != null,
            'Required key "Account[institution]" has a null value in JSON.');
        return true;
      }());

      return Account(
        id: mapValueOfType<String>(json, r'id')!,
        provider: ProviderTypeEnum.fromJson(json[r'provider'])!,
        limit: json[r'limit'] == null ? null : num.parse('${json[r'limit']}'),
        type: AccountTypeEnum.fromJson(json[r'type'])!,
        subType: AccountSubTypeEnum.fromJson(json[r'subType']),
        interestRate: json[r'interestRate'] == null
            ? null
            : num.parse('${json[r'interestRate']}'),
        isArchived: mapValueOfType<bool>(json, r'isArchived') ?? false,
        balance: num.parse('${json[r'balance']}'),
        name: mapValueOfType<String>(json, r'name')!,
        institution: Institution.fromJson(json[r'institution'])!,
        extra: mapValueOfType<Object>(json, r'extra'),
      );
    }
    return null;
  }

  static List<Account> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <Account>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = Account.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, Account> mapFromJson(dynamic json) {
    final map = <String, Account>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = Account.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of Account-objects as value to a dart map
  static Map<String, List<Account>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<Account>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = Account.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'id',
    'provider',
    'type',
    'balance',
    'name',
    'institution',
  };
}
