$ErrorActionPreference = 'Continue'
$api = 'http://localhost:5000/api'
function Check($name, $script) {
  try { $r = & $script; "$name => OK" }
  catch { "$name => FAIL: $($_.Exception.Message) $($_.ErrorDetails.Message)" }
}
$tech = Invoke-RestMethod -Method Post -Uri "$api/auth/login" -ContentType 'application/json' -Body '{"email":"ravi.ug@memu.local","password":"Tech@123"}'
$th = @{Authorization="Bearer $($tech.token)"}
$sup = Invoke-RestMethod -Method Post -Uri "$api/auth/login" -ContentType 'application/json' -Body '{"email":"supervisor@memu.local","password":"Supervisor@123"}'
$sh = @{Authorization="Bearer $($sup.token)"}
$adm = Invoke-RestMethod -Method Post -Uri "$api/auth/login" -ContentType 'application/json' -Body '{"email":"admin@memu.local","password":"Admin@123"}'
$ah = @{Authorization="Bearer $($adm.token)"}

Check 'GET /dashboard/technician' { Invoke-RestMethod "$api/dashboard/technician" -Headers $th | Out-Null }
Check 'GET /dashboard/supervisor' { Invoke-RestMethod "$api/dashboard/supervisor" -Headers $sh | Out-Null }
Check 'GET /dashboard/supervisor/activity' { Invoke-RestMethod "$api/dashboard/supervisor/activity?days=7" -Headers $sh | Out-Null }
Check 'GET /dashboard/admin' { Invoke-RestMethod "$api/dashboard/admin" -Headers $ah | Out-Null }
Check 'GET /inspections (tech)' { Invoke-RestMethod "$api/inspections?limit=5" -Headers $th | Out-Null }
Check 'GET /inspections (sup filters)' { Invoke-RestMethod "$api/inspections?status=SUBMITTED&teamId=x&from=2026-01-01&to=2026-12-31&search=test" -Headers $sh | Out-Null }
Check 'GET /inspections/:id detail' { $l = Invoke-RestMethod "$api/inspections?limit=1" -Headers $sh; Invoke-RestMethod "$api/inspections/$($l.sessions[0].id)" -Headers $sh | Out-Null }
Check 'GET /notifications' { Invoke-RestMethod "$api/notifications" -Headers $th | Out-Null }
Check 'GET /notifications/unread-count' { Invoke-RestMethod "$api/notifications/unread-count" -Headers $th | Out-Null }
Check 'GET /users (sup)' { Invoke-RestMethod "$api/users" -Headers $sh | Out-Null }
Check 'GET /teams' { Invoke-RestMethod "$api/teams" -Headers $th | Out-Null }
Check 'GET /rakes' { Invoke-RestMethod "$api/rakes" -Headers $th | Out-Null }
Check 'GET /points' { Invoke-RestMethod "$api/points" -Headers $th | Out-Null }
Check 'GET /reports' { Invoke-RestMethod "$api/reports" -Headers $sh | Out-Null }
Check 'GET /recipients (sup)' { Invoke-RestMethod "$api/recipients" -Headers $sh | Out-Null }
Check 'GET /sync/status' { Invoke-RestMethod "$api/sync/status" -Headers $ah | Out-Null }
Check 'GET /audit' { Invoke-RestMethod "$api/audit?limit=10" -Headers $ah | Out-Null }
Check 'GET /settings (admin)' { Invoke-RestMethod "$api/settings" -Headers $ah | Out-Null }
Check 'PUT /settings' { Invoke-RestMethod "$api/settings" -Method Put -Headers $ah -ContentType 'application/json' -Body '{"companyName":"MEMU Test"}' | Out-Null }
Check 'GET /auth/me' { Invoke-RestMethod "$api/auth/me" -Headers $th | Out-Null }
Check 'REPORT DOWNLOAD pdf' {
  $rep = Invoke-RestMethod "$api/reports" -Headers $sh
  $r = $rep | Where-Object {$_.pdfPath} | Select-Object -First 1
  $resp = Invoke-WebRequest "$api/reports/$($r.id)/download/pdf" -Headers $th -UseBasicParsing
  if ($resp.StatusCode -ne 200) { throw "status $($resp.StatusCode)" }
}
Check 'REPORT DOWNLOAD excel' {
  $rep = Invoke-RestMethod "$api/reports" -Headers $sh
  $r = $rep | Where-Object {$_.excelPath} | Select-Object -First 1
  $resp = Invoke-WebRequest "$api/reports/$($r.id)/download/excel" -Headers $th -UseBasicParsing
  if ($resp.StatusCode -ne 200) { throw "status $($resp.StatusCode)" }
}
Check 'RBAC: tech cannot list users' {
  try { Invoke-RestMethod "$api/users" -Headers $th | Out-Null; throw 'should-have-failed' } catch { if ($_.Exception.Message -match 'should-have-failed') { throw 'RBAC BROKEN' } }
}
Check 'RBAC: tech cannot review' {
  $l = Invoke-RestMethod "$api/inspections?limit=1&status=DRAFT" -Headers $th
  if ($l.sessions.Count -gt 0) {
    try { Invoke-RestMethod "$api/inspections/$($l.sessions[0].id)/review" -Method Post -Headers $th -ContentType 'application/json' -Body '{"action":"APPROVE"}'; throw 'should-have-failed' } catch { if ($_.Exception.Message -match 'should-have-failed') { throw 'RBAC BROKEN' } }
  }
}
Check 'RBAC: sup cannot create user' {
  try { Invoke-RestMethod "$api/users" -Method Post -Headers $sh -ContentType 'application/json' -Body '{"name":"x","email":"x@x.x","password":"12345678","role":"TECHNICIAN","teamId":"x"}'; throw 'should-have-failed' } catch { if ($_.Exception.Message -match 'should-have-failed') { throw 'RBAC BROKEN' } }
}
Check 'duplicate point rejected' {
  $pts = Invoke-RestMethod "$api/points" -Headers $th
  $body = @{rakeId=(Invoke-RestMethod "$api/rakes" -Headers $th)[0].id; readings=@(@{pointId=$pts[0].id; temperature=40},@{pointId=$pts[0].id; temperature=41})} | ConvertTo-Json -Depth 5
  try { Invoke-RestMethod "$api/inspections" -Method Post -Headers $th -ContentType 'application/json' -Body $body; throw 'should-have-failed' } catch { if ($_.Exception.Message -match 'should-have-failed') { throw 'DUP CHECK BROKEN' } }
}
"DONE"
