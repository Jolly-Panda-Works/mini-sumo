param([switch]$SetupHost)
$ErrorActionPreference = 'Stop'
Set-Location "$PSScriptRoot\web"
function Read-PrivateValue($label) {
    $value = Read-Host $label -AsSecureString
    return [System.Net.NetworkCredential]::new('', $value).Password.Trim()
}
try {
    $env:BLAZIUM_ACCESS_TOKEN = Read-PrivateValue 'Mini Sumo upload access token'
    $env:BLAZIUM_SECRET_KEY = Read-PrivateValue 'Mini Sumo upload secret'
    if (!$env:BLAZIUM_ACCESS_TOKEN -or !$env:BLAZIUM_SECRET_KEY) { throw 'Both values are required.' }
    if ($SetupHost) {
        Write-Host "Required game server: sumo.useffarahmand.com"
        & ..\chauffeur.exe hosts list
        if ($LASTEXITCODE) { throw 'Could not list hosts. Check the project upload keys and network.' }
        $listing = & ..\chauffeur.exe hosts list --json
        if ($LASTEXITCODE) { throw 'Could not check the old host.' }
        $old = ($listing | ConvertFrom-Json).connect_hosts | Where-Object { $_.host -eq 'sumo.ryujin.fans' }
        if ($old) {
            Write-Host "Old server sumo.ryujin.fans (ID $($old.id)). Removing it can disconnect older builds."
            if ((Read-Host 'Type REMOVE to free the slot, or Enter to cancel') -ne 'REMOVE') { return }
            & ..\chauffeur.exe hosts remove --id $old.id
            if ($LASTEXITCODE) { throw 'Could not free the old host slot.' }
        }
        $choice = Read-Host 'If missing, type ADD to register sumo.useffarahmand.com. If listed, press Enter'
        if ($choice -eq 'ADD') {
            & ..\chauffeur.exe hosts add --host sumo.useffarahmand.com
            if ($LASTEXITCODE) { throw 'Registration failed. Check host slots and permissions.' }
            & ..\chauffeur.exe hosts list
            if ($LASTEXITCODE) { throw 'Could not refresh the host list.' }
        }
        Write-Host 'For a pending host, publish the TXT record shown above in DNS for useffarahmand.com.'
        $hostId = Read-Host 'Enter the numeric ID of sumo.useffarahmand.com to verify, READY if already verified, or Enter to exit'
        if (!$hostId) { return }
        if ($hostId -ne 'READY') {
            if ($hostId -notmatch '^[0-9]+$') { throw 'Expected a numeric host ID.' }
            & ..\chauffeur.exe hosts verify --id $hostId
            if ($LASTEXITCODE) { throw 'Check the DNS TXT record and retry later. No upload attempted.' }
            & ..\chauffeur.exe hosts list
            if ($LASTEXITCODE) { return }
        }
        if ((Read-Host 'Only if sumo.useffarahmand.com is verified, type UPLOAD to upload this build') -ne 'UPLOAD') { return }
    }
    & ..\chauffeur.exe addfiles --asset ..\web-files.yml --web-engine web --web-version 1 --web-variant three
    if ($LASTEXITCODE) { throw 'Upload failed. Check the message above.' }
} finally {
    $env:BLAZIUM_ACCESS_TOKEN = $null
    $env:BLAZIUM_SECRET_KEY = $null
}

