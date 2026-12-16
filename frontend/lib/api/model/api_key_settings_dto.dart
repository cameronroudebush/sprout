//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of openapi.api;

class ApiKeySettingsDTO {
  /// Returns a new [ApiKeySettingsDTO] instance.
  ApiKeySettingsDTO({
    required this.configured,
    required this.readOnly,
  });

  /// Whether the user has an API key configured.
  bool configured;

  /// Whether the API key is restricted to read-only access.
  bool readOnly;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is ApiKeySettingsDTO &&
          other.configured == configured &&
          other.readOnly == readOnly;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (configured.hashCode) + (readOnly.hashCode);

  @override
  String toString() =>
      'ApiKeySettingsDTO[configured=$configured, readOnly=$readOnly]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'configured'] = this.configured;
    json[r'readOnly'] = this.readOnly;
    return json;
  }

  /// Returns a new [ApiKeySettingsDTO] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static ApiKeySettingsDTO? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'configured'),
            'Required key "ApiKeySettingsDTO[configured]" is missing from JSON.');
        assert(json[r'configured'] != null,
            'Required key "ApiKeySettingsDTO[configured]" has a null value in JSON.');
        assert(json.containsKey(r'readOnly'),
            'Required key "ApiKeySettingsDTO[readOnly]" is missing from JSON.');
        assert(json[r'readOnly'] != null,
            'Required key "ApiKeySettingsDTO[readOnly]" has a null value in JSON.');
        return true;
      }());

      return ApiKeySettingsDTO(
        configured: mapValueOfType<bool>(json, r'configured')!,
        readOnly: mapValueOfType<bool>(json, r'readOnly')!,
      );
    }
    return null;
  }

  static List<ApiKeySettingsDTO> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <ApiKeySettingsDTO>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = ApiKeySettingsDTO.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, ApiKeySettingsDTO> mapFromJson(dynamic json) {
    final map = <String, ApiKeySettingsDTO>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = ApiKeySettingsDTO.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of ApiKeySettingsDTO-objects as value to a dart map
  static Map<String, List<ApiKeySettingsDTO>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<ApiKeySettingsDTO>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = ApiKeySettingsDTO.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'configured',
    'readOnly',
  };
}
