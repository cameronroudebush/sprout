import { ApiProperty } from "@nestjs/swagger";
import { IsBoolean } from "class-validator";

/** API key access mode update. */
export class ApiKeySettingsUpdateDTO {
  @ApiProperty({ description: "Whether the API key should be restricted to read-only access." })
  @IsBoolean()
  readOnly: boolean;
}
