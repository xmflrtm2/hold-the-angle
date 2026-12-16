# A numbered JPEG sequence (one image per frame) + a WAV -> 1080p H.264/AAC MP4 with Windows.Media.Editing (nothing to download).
# Usage: encode.ps1 -Frames <dir with t000000.jpg ...> -Audio <wav> -Out <mp4> [-Fps 30]
param([string]$Frames, [string]$Audio, [string]$Out, [double]$Fps = 30, [switch]$Ceil, [switch]$Exact)
$ProgressPreference = 'SilentlyContinue'
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Storage.StorageFolder, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Media.Editing.MediaComposition, Windows.Media.Editing, ContentType = WindowsRuntime]
$null = [Windows.Media.Editing.MediaClip, Windows.Media.Editing, ContentType = WindowsRuntime]
$null = [Windows.Media.Editing.BackgroundAudioTrack, Windows.Media.Editing, ContentType = WindowsRuntime]
$null = [Windows.Media.Transcoding.TranscodeFailureReason, Windows.Media.Transcoding, ContentType = WindowsRuntime]
$null = [Windows.Media.MediaProperties.MediaEncodingProfile, Windows.Media.MediaProperties, ContentType = WindowsRuntime]
$ext = [System.WindowsRuntimeSystemExtensions].GetMethods()
$asTask1 = $ext | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
$asTaskP = $ext | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperationWithProgress`2' } | Select-Object -First 1
function Await($op, [Type]$t) { $task = $asTask1.MakeGenericMethod($t).Invoke($null, @($op)); $task.Wait(-1) | Out-Null; $task.Result }
function File($p) { Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($p)) ([Windows.Storage.StorageFile]) }
function Add-To($list, $item, [Type]$t) { [System.Collections.Generic.ICollection`1].MakeGenericType($t).GetMethod('Add').Invoke($list, @($item.psobject.BaseObject)) | Out-Null }

$t0 = Get-Date
$comp = New-Object Windows.Media.Editing.MediaComposition
$files = Get-ChildItem $Frames -Filter *.jpg | Sort-Object Name
# Integer ticks per frame, with the remainder carried so the total stays exact (30 fps = 333333.33 ticks).
$tick = 10000000.0 / $Fps; $acc = 0.0; $n = 0
foreach ($f in $files) {
  if ($Exact) { $d = [long][math]::Floor($tick) } elseif ($Ceil) { $d = [long][math]::Ceiling($tick) } else { $acc += $tick; $d = [long][math]::Floor($acc); $acc -= $d }
  $clip = Await ([Windows.Media.Editing.MediaClip]::CreateFromImageFileAsync((File $f.FullName), [TimeSpan]::FromTicks($d))) ([Windows.Media.Editing.MediaClip])
  Add-To $comp.Clips $clip ([Windows.Media.Editing.MediaClip])
  $n++
}
"clips: $n  duration $($comp.Duration)  built in $([int]((Get-Date) - $t0).TotalSeconds)s"
if ($Audio) {
  $a = Await ([Windows.Media.Editing.BackgroundAudioTrack]::CreateFromFileAsync((File $Audio))) ([Windows.Media.Editing.BackgroundAudioTrack])
  if ($a.OriginalDuration -gt $comp.Duration) { $a.TrimTimeFromEnd = $a.OriginalDuration - $comp.Duration }
  Add-To $comp.BackgroundAudioTracks $a ([Windows.Media.Editing.BackgroundAudioTrack])
}
$dir = Split-Path $Out; $name = Split-Path $Out -Leaf
$folder = Await ([Windows.Storage.StorageFolder]::GetFolderFromPathAsync($dir)) ([Windows.Storage.StorageFolder])
$outF = Await ($folder.CreateFileAsync($name, [Windows.Storage.CreationCollisionOption]::ReplaceExisting)) ([Windows.Storage.StorageFile])
$profile = [Windows.Media.MediaProperties.MediaEncodingProfile]::CreateMp4([Windows.Media.MediaProperties.VideoEncodingQuality]::HD1080p)
if ($Exact) { $profile.Video.FrameRate.Numerator = [uint32]10000000; $profile.Video.FrameRate.Denominator = [uint32][math]::Floor(10000000.0 / $Fps) }
else { $profile.Video.FrameRate.Numerator = [uint32]$Fps; $profile.Video.FrameRate.Denominator = 1 }
$profile.Video.Bitrate = 16000000
$op = $comp.RenderToFileAsync($outF, [Windows.Media.Editing.MediaTrimmingPreference]::Precise, $profile)
$task = $asTaskP.MakeGenericMethod([Windows.Media.Transcoding.TranscodeFailureReason], [double]).Invoke($null, @($op))
$task.Wait(-1) | Out-Null
"render: $($task.Result)  $($comp.Duration)  total $([int]((Get-Date) - $t0).TotalSeconds)s"
