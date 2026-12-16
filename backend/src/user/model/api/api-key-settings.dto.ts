import { ApiProperty } from "@nestjs/swagger";

/** API key status and configured access mode. */
export class ApiKeySettingsDTO {
  @ApiProperty({ description: "Whether the user has an API key configured." })
  configured: boolean;

  @ApiProperty({ description: "Whether the API key is restricted to read-only access." })
  readOnly: boolean;
}
