import { ApiProperty } from "@nestjs/swagger";

export class PortfolioSummaryDto {
  @ApiProperty({
    description:
      "Total current market value of the user's portfolio in their configured currency, including pending mutual-fund NAVs at their latest quoted value.",
    example: 125000.5,
  })
  totalValue!: number;

  @ApiProperty({ description: "Total current market value excluding mutual funds with pending NAVs, in the user's configured currency.", example: 120000.5 })
  totalValueWithoutPendingNavs!: number;

  @ApiProperty({ description: "Estimated value change for holdings with prices available during the current market session.", example: 1250.5 })
  dayChange!: number;

  @ApiProperty({ description: "Estimated weighted percentage change for holdings with prices available during the current market session.", example: 1.01 })
  dayChangePercent!: number;

  @ApiProperty({ description: "Whether any mutual-fund NAVs are pending.", example: true })
  hasPendingNavs!: boolean;

  @ApiProperty({ description: "Symbols of mutual funds whose NAVs have not updated since the latest market close.", type: [String], example: ["VFIAX"] })
  pendingNavSymbols!: string[];

  constructor(partial: Partial<PortfolioSummaryDto>) {
    Object.assign(this, partial);
  }
}
