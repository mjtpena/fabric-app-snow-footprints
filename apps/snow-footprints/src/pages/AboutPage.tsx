import { Callout, Card, PageHeader, Section, Table, TableWrap, Td, Th, Tr } from '@x10/shared/ui';

import { DEFAULT_MODEL_CONFIG } from '../domain/config';

export function AboutPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="About Snow Footprints"
        subtitle="Weather-adjusted footfall comparison and forecast staffing for multi-store retail."
      />

      <Card className="space-y-3 text-sm text-fg">
        <p className="m-0">
          Snow, cold, rain, and wind routinely move retail footfall by a third on the same weekday. Snow Footprints fits a
          per-store Poisson regression with a clean-week baseline offset from each store&apos;s own hourly counter history,
          strips weather out to compute a fair Weather-Normalised Index (WNI), and translates tomorrow&apos;s forecast into
          concrete staffing-hour calls.
        </p>
        <p className="m-0 text-muted">
          The app models aggregate store-hour visitor counts only and never tracks individuals.
        </p>
      </Card>

      <Section title="Model rules and thresholds">
        <TableWrap label="Domain rules and constants">
          <Table density="compact">
            <thead>
              <tr>
                <Th>Rule</Th>
                <Th>Definition</Th>
                <Th numeric>Constant</Th>
              </tr>
            </thead>
            <tbody>
              <Tr>
                <Td className="font-medium">1. Clean-week baseline</Td>
                <Td>Median of the last {DEFAULT_MODEL_CONFIG.baselineCleanWeeksWindow} same-hour counts with snow ≤ {DEFAULT_MODEL_CONFIG.cleanMaxSnowMmHr} mm/h, temp ≥ {DEFAULT_MODEL_CONFIG.cleanMinTempC} °C, unflagged.</Td>
                <Td numeric>≥ {DEFAULT_MODEL_CONFIG.minCleanWeeksForModel} clean wks</Td>
              </Tr>
              <Tr>
                <Td className="font-medium">2. Poisson IRLS fit</Td>
                <Td>ln μ = ln base + β·x on [min(snow,5), max(0,5−T)/10, min(rain,5), max(0,wind−20)/20]; flagged hours and EventLift days excluded.</Td>
                <Td numeric>λ = {DEFAULT_MODEL_CONFIG.ridgeLambda}, ≤ {DEFAULT_MODEL_CONFIG.maxIrlsIterations} iters</Td>
              </Tr>
              <Tr>
                <Td className="font-medium">3. WNI &amp; 80% band</Td>
                <Td>WNI = (actual / exp(β·x)) / base; dispersion φ = max(1, Pearson χ²/(n−p)); interval μ ± z·√(φμ).</Td>
                <Td numeric>z = {DEFAULT_MODEL_CONFIG.forecastIntervalZ}</Td>
              </Tr>
              <Tr>
                <Td className="font-medium">4. Staffing proposal</Td>
                <Td>Hourly staff = max({DEFAULT_MODEL_CONFIG.minStaffPerHour}, ceil(visitors / {DEFAULT_MODEL_CONFIG.visitorsPerStaffHour})); StaffingCall proposed at ≥ {DEFAULT_MODEL_CONFIG.staffingCallThresholdPct}% daily variance.</Td>
                <Td numeric>≥ {DEFAULT_MODEL_CONFIG.staffingCallThresholdPct}%</Td>
              </Tr>
              <Tr>
                <Td className="font-medium">5. EventLift override</Td>
                <Td>Multiplies expected visitors for that day, expires at day end, and removes the day from future IRLS fits.</Td>
                <Td numeric>≥ {DEFAULT_MODEL_CONFIG.minEventLiftReasonChars} chars</Td>
              </Tr>
            </tbody>
          </Table>
        </TableWrap>
      </Section>

      <Callout tone="info" title="Planning support notice">
        Snow Footprints supports retail roster and performance planning; it is not legal, employment, or compliance advice.
        Built by Datachain Consulting for AI @Work. Runs on Microsoft Fabric Apps.
      </Callout>
    </div>
  );
}
