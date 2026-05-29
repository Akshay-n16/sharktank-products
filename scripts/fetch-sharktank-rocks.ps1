param(
  [string]$OutDir = "data"
)

$ErrorActionPreference = "Stop"

$rawDir = Join-Path $OutDir "raw"
$processedDir = Join-Path $OutDir "processed"
New-Item -ItemType Directory -Force -Path $rawDir, $processedDir | Out-Null

$sourceUrl = "https://sharktank.rocks/api/pitches?page=1&pageSize=1000"
$response = Invoke-RestMethod -Uri $sourceUrl

$rawPath = Join-Path $rawDir "sharktank-rocks-pitches.json"
$csvPath = Join-Path $processedDir "sharktank-india-products-seed.csv"

$response | ConvertTo-Json -Depth 10 | Set-Content -Encoding UTF8 $rawPath

$response.data |
  Select-Object `
    seasonNumber,
    episodeNumber,
    pitchNumber,
    startupName,
    industry,
    businessDescription,
    companyWebsite,
    originalAirDate,
    episodeTitle,
    pitchersCity,
    pitchersState,
    originalAskAmount,
    originalOfferedEquity,
    valuationRequested,
    receivedOffer,
    acceptedOffer,
    totalDealAmount,
    totalDealEquity,
    totalDealDebt,
    debtInterest,
    royaltyPercentage,
    royaltyRecoupedAmount,
    numberOfSharksInDeal,
    investedGuestName,
    allGuestNames,
    namitaInvestmentAmount,
    vineetaInvestmentAmount,
    anupamInvestmentAmount,
    amanInvestmentAmount,
    peyushInvestmentAmount,
    riteshInvestmentAmount,
    amitInvestmentAmount,
    guestInvestmentAmount |
  Export-Csv -NoTypeInformation -Encoding UTF8 $csvPath

Write-Output "Exported $($response.data.Count) pitches"
Write-Output "Raw JSON: $rawPath"
Write-Output "Seed CSV: $csvPath"
