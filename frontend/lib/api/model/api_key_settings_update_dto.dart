//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of openapi.api;

class ApiKeySettingsUpdateDTO {
  /// Returns a new [ApiKeySettingsUpdateDTO] instance.
  ApiKeySettingsUpdateDTO({
    required this.readOnly,
  });

  /// Whether the API key should be restricted to read-only access.
  bool readOnly;

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is ApiKeySettingsUpdateDTO && other.readOnly == readOnly;

  @override
  int get hashCode =>
      // ignore: unnecessary_parenthesis
      (readOnly.hashCode);

  @override
  String toString() => 'ApiKeySettingsUpdateDTO[readOnly=$readOnly]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
    json[r'readOnly'] = this.readOnly;
    return json;
  }

  /// Returns a new [ApiKeySettingsUpdateDTO] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static ApiKeySettingsUpdateDTO? fromJson(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      // Ensure that the map contains the required keys.
      // Note 1: the values aren't checked for validity beyond being non-null.
      // Note 2: this code is stripped in release mode!
      assert(() {
        assert(json.containsKey(r'readOnly'),
            'Required key "ApiKeySettingsUpdateDTO[readOnly]" is missing from JSON.');
        assert(json[r'readOnly'] != null,
            'Required key "ApiKeySettingsUpdateDTO[readOnly]" has a null value in JSON.');
        return true;
      }());

      return ApiKeySettingsUpdateDTO(
        readOnly: mapValueOfType<bool>(json, r'readOnly')!,
      );
    }
    return null;
  }

  static List<ApiKeySettingsUpdateDTO> listFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final result = <ApiKeySettingsUpdateDTO>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = ApiKeySettingsUpdateDTO.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, ApiKeySettingsUpdateDTO> mapFromJson(dynamic json) {
    final map = <String, ApiKeySettingsUpdateDTO>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = ApiKeySettingsUpdateDTO.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of ApiKeySettingsUpdateDTO-objects as value to a dart map
  static Map<String, List<ApiKeySettingsUpdateDTO>> mapListFromJson(
    dynamic json, {
    bool growable = false,
  }) {
    final map = <String, List<ApiKeySettingsUpdateDTO>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = ApiKeySettingsUpdateDTO.listFromJson(
          entry.value,
          growable: growable,
        );
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'readOnly',
  };
}
