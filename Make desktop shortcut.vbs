' Roll Ready: double-click this file (on Windows) to put a "Roll Ready" icon on your desktop.
' The icon opens the app straight from this folder: no PowerShell or command window needed.
' Run "npm install" once in this folder first, so the app's Electron runtime is here.
' (If you installed Roll Ready with the installer, you already have a desktop icon and don't need this.)
Option Explicit
Dim fso, sh, here, exe, lnk
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
here = fso.GetParentFolderName(WScript.ScriptFullName)
exe = here & "\node_modules\electron\dist\electron.exe"
If Not fso.FileExists(exe) Then
  MsgBox "Roll Ready isn't set up in this folder yet." & vbCrLf & vbCrLf & _
    "Open a terminal in this folder once and run:  npm install" & vbCrLf & _
    "then double-click this file again.", vbExclamation, "Roll Ready"
  WScript.Quit 1
End If
Set lnk = sh.CreateShortcut(sh.SpecialFolders("Desktop") & "\Roll Ready.lnk")
lnk.TargetPath = exe
lnk.Arguments = """" & here & """"
lnk.WorkingDirectory = here
lnk.IconLocation = here & "\build\icon.ico"
lnk.Description = "Roll Ready"
lnk.Save
MsgBox "Done. There's a Roll Ready icon on your desktop now." & vbCrLf & vbCrLf & _
  "You can also right-click it and choose Pin to Start or Pin to taskbar.", vbInformation, "Roll Ready"
