$ErrorActionPreference = 'Stop'
$api = 'http://localhost:5000/api'

# 1. Technician login
$tech = Invoke-RestMethod -Method Post -Uri "$api/auth/login" -ContentType 'application/json' -Body '{"email":"ravi.ug@memu.local","password":"Tech@123"}'
$th = @{Authorization="Bearer $($tech.token)"}
"TECH LOGIN OK: $($tech.user.name) / $($tech.user.team.name)"

# 2. Fetch rake + points
$rakes = Invoke-RestMethod -Uri "$api/rakes" -Headers $th
$pts = Invoke-RestMethod -Uri "$api/points" -Headers $th
$p1 = ($pts | Where-Object {$_.pointCode -eq 'UG-P01'}).id
$p2 = ($pts | Where-Object {$_.pointCode -eq 'UG-P02'}).id

# 3. Create inspection (draft) with 2 readings
$body = @{rakeId=$rakes[0].id; inspectionDate='2026-12-11'; readings=@(@{pointId=$p1; temperature=45.2}, @{pointId=$p2; temperature=46.1})} | ConvertTo-Json -Depth 5
$insp = Invoke-RestMethod -Method Post -Uri "$api/inspections" -Headers $th -ContentType 'application/json' -Body $body
"CREATED: $($insp.sessionCode) id=$($insp.id)"

# 4. Edit draft (change temp)
$edit = @{readings=@(@{pointId=$p1; temperature=45.5; reason='typo fix'}, @{pointId=$p2; temperature=46.1})} | ConvertTo-Json -Depth 5
Invoke-RestMethod -Method Put -Uri "$api/inspections/$($insp.id)" -Headers $th -ContentType 'application/json' -Body $edit | Out-Null
"DRAFT EDITED"

# 5. Submit
Invoke-RestMethod -Method Post -Uri "$api/inspections/$($insp.id)/submit" -Headers $th | Out-Null
"SUBMITTED"

# 6. Supervisor login + review: request correction on reading 1
$sup = Invoke-RestMethod -Method Post -Uri "$api/auth/login" -ContentType 'application/json' -Body '{"email":"supervisor@memu.local","password":"Supervisor@123"}'
$sh = @{Authorization="Bearer $($sup.token)"}
"SUP LOGIN OK: $($sup.user.name)"
$detail = Invoke-RestMethod -Uri "$api/inspections/$($insp.id)" -Headers $sh
$rid = $detail.readings[0].id
Invoke-RestMethod -Method Post -Uri "$api/inspections/$($insp.id)/review" -Headers $sh -ContentType 'application/json' -Body (@{action='REQUEST_CORRECTION'; remarks='Recheck point UG-P01 temperature'; readingIds=@($rid)} | ConvertTo-Json) | Out-Null
"CORRECTION REQUESTED"

# 7. Technician fixes and resubmits
$fix = @{readings=@(@{pointId=$p1; temperature=45.8; reason='corrected per supervisor'}, @{pointId=$p2; temperature=46.1})} | ConvertTo-Json -Depth 5
Invoke-RestMethod -Method Put -Uri "$api/inspections/$($insp.id)" -Headers $th -ContentType 'application/json' -Body $fix | Out-Null
Invoke-RestMethod -Method Post -Uri "$api/inspections/$($insp.id)/submit" -Headers $th | Out-Null
"RESUBMITTED"

# 8. Supervisor approves then final-approves
Invoke-RestMethod -Method Post -Uri "$api/inspections/$($insp.id)/review" -Headers $sh -ContentType 'application/json' -Body (@{action='APPROVE'; remarks='Looks good'} | ConvertTo-Json) | Out-Null
Invoke-RestMethod -Method Post -Uri "$api/inspections/$($insp.id)/final-approve" -Headers $sh -ContentType 'application/json' -Body (@{remarks='Final'} | ConvertTo-Json) | Out-Null
"FINAL APPROVED + LOCKED"

# 9. Verify locked: technician edit should fail
try {
  Invoke-RestMethod -Method Put -Uri "$api/inspections/$($insp.id)" -Headers $th -ContentType 'application/json' -Body $fix
  "LOCK TEST FAILED (edit allowed)"
} catch { "LOCK TEST PASSED: $($_.ErrorDetails.Message)" }

# 10. Admin login + reopen attempt without reason should fail; with reason should pass
$adm = Invoke-RestMethod -Method Post -Uri "$api/auth/login" -ContentType 'application/json' -Body '{"email":"admin@memu.local","password":"Admin@123"}'
$ah = @{Authorization="Bearer $($adm.token)"}
try {
  Invoke-RestMethod -Method Post -Uri "$api/inspections/$($insp.id)/reopen" -Headers $ah -ContentType 'application/json' -Body (@{reason=''} | ConvertTo-Json)
  "REOPEN-NO-REASON TEST FAILED"
} catch { "REOPEN REASON REQUIRED: OK" }
Invoke-RestMethod -Method Post -Uri "$api/inspections/$($insp.id)/reopen" -Headers $ah -ContentType 'application/json' -Body (@{reason='QA verification reopen'} | ConvertTo-Json) | Out-Null
"REOPENED BY ADMIN"

# 11. Reports: generate for today
$rep = Invoke-RestMethod -Method Post -Uri "$api/reports/generate" -Headers $sh -ContentType 'application/json' -Body (@{periodStart='2026-12-11'; periodEnd='2026-12-11'; type='CUSTOM'; sendEmail=$false} | ConvertTo-Json)
"REPORT: $($rep.reportCode) pdf=$($rep.pdfPath) xlsx=$($rep.excelPath)"

# 12. Dashboard sanity
$dash = Invoke-RestMethod -Uri "$api/dashboard/supervisor" -Headers $sh
"DASHBOARD: sessions=$($dash.sessions) readings=$($dash.readings)"
"ALL SMOKE TESTS DONE"
