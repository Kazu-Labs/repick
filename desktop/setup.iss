[Setup]
AppId=KazuLabs.Repick
AppName=Repick
AppVersion={#Version}
PrivilegesRequired=lowest
DefaultDirName={localappdata}\Programs\Repick
OutputDir=..\dist\desktop
OutputBaseFilename=repick-{#Version}-windows-x64
Compression=lzma2
SolidCompression=yes
[Files]
Source: "..\dist\desktop\windows\*"; DestDir: "{app}"; Flags: recursesubdirs
[Icons]
Name: "{autoprograms}\Repick"; Filename: "{app}\node.exe"; Parameters: """{app}\plugin\cli.mjs"" desktop"; WorkingDir: "{app}"; Flags: runminimized
