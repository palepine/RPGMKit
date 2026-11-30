<#
.SYNOPSIS
Installs RPGM Mod Kit and one or more JavaScript mods into an unpacked RPG Maker MV/MZ game.

.DESCRIPTION
Detects the game layout, copies plugin files, enables them in plugins.js and creates a backup.

.PARAMETER GamePath
Path to the unpacked game directory containing www/js/plugins.js (MV) or js/plugins.js (MZ).

.PARAMETER ModPath
Optional JavaScript mod paths. Multiple paths can be supplied as an array or separated by commas/semicolons. When omitted, the stock RPGMModKit_Basics plugin is installed.

.PARAMETER CoreOnly
Install only RPGMModKit.js when ModPath is omitted.

.EXAMPLE
powershell -ExecutionPolicy Bypass -File .\tools\install-mod.ps1 -GamePath "E:\path\to\target"

.EXAMPLE
powershell -ExecutionPolicy Bypass -File .\tools\install-mod.ps1 -GamePath "E:\path\to\target" -ModPath ".\My_Mod.js"
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true, Position = 0)]
  [string]$GamePath,

  [Parameter(Position = 1)]
  [string[]]$ModPath = @(),

  [switch]$CoreOnly
)

$ErrorActionPreference = 'Stop'
$toolRoot = Split-Path -Parent $PSScriptRoot

function Get-GameLayout
{
  param([string]$Path)

  $root = (Resolve-Path -LiteralPath $Path).Path

  $candidates = @(
    (Join-Path $root 'www\js\plugins.js'),
    (Join-Path $root 'js\plugins.js')
  )

  $pluginsFile = $candidates |
    Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } |
    Select-Object -First 1

  if (-not $pluginsFile)
  {
    throw "Could not find www/js/plugins.js or js/plugins.js below '$root'. The game must be unpacked."
  }

  $jsDirectory = Split-Path -Parent $pluginsFile
  $pluginDirectory = Join-Path $jsDirectory 'plugins'

  if (-not (Test-Path -LiteralPath $pluginDirectory -PathType Container))
  {
    throw "Plugin directory '$pluginDirectory' does not exist."
  }

  $engine =
    if (Test-Path -LiteralPath (Join-Path $jsDirectory 'rmmz_core.js'))     { 'MZ' }
    elseif (Test-Path -LiteralPath (Join-Path $jsDirectory 'rpg_core.js'))  { 'MV' }
    else                                                                    { 'Unknown MV/MZ-compatible' }

  [pscustomobject]@{
    Root = $root
    PluginsFile = $pluginsFile
    PluginDirectory = $pluginDirectory
    Engine = $engine
  }
}

function Get-PluginArrayRange
{
  param([string]$Text)

  $assignment = [regex]::Match($Text, 'var\s+\$plugins\s*=')

  if (-not $assignment.Success)
  {
    throw 'plugins.js does not contain a "var $plugins =" assignment.'
  }

  $start = $Text.IndexOf( '[', $assignment.Index + $assignment.Length )

  if ($start -lt 0)
  {
    throw 'Could not find the plugin array opening bracket.'
  }

  $depth = 0
  $quote = [char]0
  $escaped = $false

  for ($index = $start; $index -lt $Text.Length; $index += 1)
  {
    $character = $Text[$index]
    if ($quote -ne [char]0)
    {
      if ($escaped)
      {
        $escaped = $false
        continue
      }
      if ($character -eq '\')
      {
        $escaped = $true
        continue
      }
      if ($character -eq $quote)
      {
        $quote = [char]0
      }
      continue
    }

    if ($character -eq '"' -or $character -eq "'")
    {
      $quote = $character
      continue
    }
    if ($character -eq '[')
    {
      $depth += 1
      continue
    }
    if ($character -eq ']')
    {
      $depth -= 1
      if ($depth -eq 0)
      {
        return [pscustomobject]@{ Start = $start; Length = $index - $start + 1 }
      }
    }
  }

  throw 'Could not find the plugin array closing bracket.'
}

function Read-PluginDocument
{
  param([string]$Path)

  $text = [IO.File]::ReadAllText($Path)
  $range = Get-PluginArrayRange -Text $text
  $json = $text.Substring($range.Start, $range.Length)

  try
  {
    $convert = Get-Command ConvertFrom-Json
    if ($convert.Parameters.ContainsKey('AsHashtable'))
    {
      $plugins = @($json | ConvertFrom-Json -AsHashtable)
    }
    else
    {
      Add-Type -AssemblyName System.Web.Extensions
      $serializer = New-Object System.Web.Script.Serialization.JavaScriptSerializer
      $serializer.MaxJsonLength = [int]::MaxValue
      $serializer.RecursionLimit = 500
      $plugins = @($serializer.DeserializeObject($json))
    }
  }
  catch
  {
    throw "plugins.js could not be parsed safely: $($_.Exception.Message)"
  }

  [pscustomobject]@{ Text = $text; Range = $range; Plugins = $plugins }
}

function Get-PluginDescription
{
  param([string]$Path, [string]$Fallback)

  $source = [IO.File]::ReadAllText($Path)
  $match = [regex]::Match($source, '(?m)^\s*\*\s*@plugindesc\s+(.+?)\s*$')

  if ($match.Success)
  {
    return $match.Groups[1].Value.Trim()
  }
  return $Fallback
}

function New-InstallFile
{
  param([string]$Source, [string]$Description, $Parameters)

  $resolved = (Resolve-Path -LiteralPath $Source).Path

  if ([IO.Path]::GetExtension($resolved) -ne '.js')
  {
    throw "Mod '$resolved' must be a .js file."
  }

  $name = [IO.Path]::GetFileNameWithoutExtension($resolved)

  if ($name -notmatch '^[A-Za-z0-9_]+$')
  {
    throw "Plugin filename '$name.js' may contain only ASCII letters, numbers and underscores."
  }

  [pscustomobject]@{
    Name = $name
    Source = $resolved
    Description = Get-PluginDescription -Path $resolved -Fallback $Description
    Parameters = if ($null -eq $Parameters) { [pscustomobject]@{} } else { $Parameters }
  }
}

function Get-ExistingEntry
{
  param([object[]]$Plugins, [string]$Name)

  return $Plugins | Where-Object { $_.name -eq $Name } | Select-Object -First 1
}

function Set-EntryValue
{
  param($Entry, [string]$Name, $Value)

  if ($Entry -is [Collections.IDictionary])
  {
    $Entry[$Name] = $Value
  }
  else
  {
    $property = $Entry.PSObject.Properties[$Name]
    if ($property) { $property.Value = $Value }
    else { Add-Member -InputObject $Entry -NotePropertyName $Name -NotePropertyValue $Value }
  }
}

function Install-Entry
{
  param([Collections.ArrayList]$Plugins, $File)

  $entry = Get-ExistingEntry -Plugins @($Plugins) -Name $File.Name

  if ($entry)
  {
    Set-EntryValue -Entry $entry -Name 'status' -Value $true
    Set-EntryValue -Entry $entry -Name 'description' -Value $File.Description
    if ($null -eq $entry.parameters)
    {
      Set-EntryValue -Entry $entry -Name 'parameters' -Value $File.Parameters
    }
    Write-Host "Enabled existing plugin entry: $($File.Name)"
    return
  }

  [void]$Plugins.Add(
    [pscustomobject]@{
      name = $File.Name
      status = $true
      description = $File.Description
      parameters = $File.Parameters
    }
  )

  Write-Host "Added plugin entry: $($File.Name)"
}

function New-BackupDirectory
{
  param($Layout)

  $stamp = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
  $backup = Join-Path $Layout.Root ".rpgm-mod-kit\backups\$stamp"
  New-Item -ItemType Directory -Path $backup -Force | Out-Null
  Copy-Item -LiteralPath $Layout.PluginsFile -Destination (Join-Path $backup 'plugins.js')
  return $backup
}

function Write-PluginDocument
{
  param($Layout, $Document, [object[]]$Plugins)

  $json = ConvertTo-Json -InputObject @($Plugins) -Depth 100
  $prefix = $Document.Text.Substring(0, $Document.Range.Start)
  $suffix = $Document.Text.Substring($Document.Range.Start + $Document.Range.Length)
  $encoding = New-Object Text.UTF8Encoding($false)
  [IO.File]::WriteAllText($Layout.PluginsFile, $prefix + $json + $suffix, $encoding)
}

function Install-Mods
{
  param($Layout)

  $requestedModPaths = @()

  foreach ($value in $ModPath)
  {
    $requestedModPaths += @($value -split '[,;]' | Where-Object { -not [string]::IsNullOrWhiteSpace($_) } | ForEach-Object { $_.Trim() })
  }

  $files = @(
    New-InstallFile `
      -Source (Join-Path $toolRoot 'runtime\RPGMModKit.js') `
      -Description 'RPGM Mod Kit core' `
      -Parameters ([pscustomobject]@{ OpenKey = 'F7'; Title = 'RPGM Mod Kit'; AccentColor = '#8be9fd' })
  )

  if ($requestedModPaths.Count -gt 0)
  {
    foreach ($path in $requestedModPaths)
    {
      $files += New-InstallFile -Source $path -Description 'RPGM Mod Kit mod' -Parameters $null
    }
  }
  elseif (-not $CoreOnly)
  {
    $files += New-InstallFile `
      -Source (Join-Path $toolRoot 'mods\RPGMModKit_Basics.js') `
      -Description 'RPGM Mod Kit generic tools' `
      -Parameters $null
  }

  $duplicate = $files | Group-Object Name | Where-Object { $_.Count -gt 1 } | Select-Object -First 1

  if ($duplicate)
  {
    throw "Plugin '$($duplicate.Name)' was supplied more than once."
  }

  $document = Read-PluginDocument -Path $Layout.PluginsFile
  $plugins = New-Object Collections.ArrayList
  foreach ($plugin in $document.Plugins) { [void]$plugins.Add($plugin) }
  foreach ($file in $files) { Install-Entry -Plugins $plugins -File $file }

  $backup = New-BackupDirectory -Layout $Layout
  try
  {
    foreach ($file in $files)
    {
      $destination = Join-Path $Layout.PluginDirectory ($file.Name + '.js')

      if (Test-Path -LiteralPath $destination -PathType Leaf)
      {
        Copy-Item -LiteralPath $destination -Destination (Join-Path $backup ($file.Name + '.js'))
      }

      if (-not [IO.Path]::GetFullPath($file.Source).Equals([IO.Path]::GetFullPath($destination), [StringComparison]::OrdinalIgnoreCase))
      {
        Copy-Item -LiteralPath $file.Source -Destination $destination -Force
        Write-Host "Copied $($file.Name).js"
      }
      else
      {
        Write-Host "Plugin file already in place: $($file.Name).js"
      }

    }
    Write-PluginDocument -Layout $Layout -Document $document -Plugins @($plugins)
  }
  catch
  {
    Copy-Item -LiteralPath (Join-Path $backup 'plugins.js') -Destination $Layout.PluginsFile -Force
    throw "Installation failed; plugins.js was restored. Backup: $backup. $($_.Exception.Message)"
  }

  Write-Host ''
  Write-Host "Installed for RPG Maker $($Layout.Engine)." -ForegroundColor Green
  Write-Host "Backup: $backup"
  Write-Host 'Launch the game and press F7 to open RPGM Mod Kit.'
}

$layout = Get-GameLayout -Path $GamePath
Install-Mods -Layout $layout