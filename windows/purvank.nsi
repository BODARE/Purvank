; Small Windows installer: adds shortcuts that open Purvank in its own window with Edge or Chrome.
; Build: windows/build.sh   (needs makensis)
Unicode true
Target amd64-unicode
!include "LogicLib.nsh"
!include "MUI2.nsh"
!ifndef URL
  !define URL "https://purvank.onrender.com/login"
!endif
Name "Purvank"
OutFile "../public/download/Purvank-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\Purvank"
RequestExecutionLevel user
SetCompressor /SOLID lzma
!define MUI_ICON "purvank.ico"
!define MUI_UNICON "purvank.ico"
!define MUI_WELCOMEPAGE_TITLE "Install Purvank"
!define MUI_WELCOMEPAGE_TEXT "This adds Purvank to your desktop and Start menu. It opens in its own window and always shows the newest version, so you need an internet connection to use it."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "Open Purvank"
!define MUI_FINISHPAGE_RUN_FUNCTION OpenApp
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
VIProductVersion "1.2.0.0"
VIAddVersionKey "ProductName" "Purvank"
VIAddVersionKey "FileDescription" "Purvank Setup"
VIAddVersionKey "FileVersion" "1.2.0.0"
VIAddVersionKey "LegalCopyright" "Purvank"
!define UN "Software\Microsoft\Windows\CurrentVersion\Uninstall\Purvank"
Var Browser

!macro Try path
  ${If} $Browser == ""
  ${AndIf} ${FileExists} "${path}"
    StrCpy $Browser "${path}"
  ${EndIf}
!macroend
Function FindBrowser
  StrCpy $Browser ""
  !insertmacro Try "$PROGRAMFILES32\Microsoft\Edge\Application\msedge.exe"
  !insertmacro Try "$PROGRAMFILES64\Microsoft\Edge\Application\msedge.exe"
  !insertmacro Try "$PROGRAMFILES64\Google\Chrome\Application\chrome.exe"
  !insertmacro Try "$PROGRAMFILES32\Google\Chrome\Application\chrome.exe"
  !insertmacro Try "$LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
FunctionEnd
Function OpenApp
  ExecShell "open" "$DESKTOP\Purvank.lnk"
FunctionEnd

Section
  SetOutPath "$INSTDIR"
  File "purvank.ico"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  Call FindBrowser
  ${If} $Browser != ""
    CreateShortCut "$DESKTOP\Purvank.lnk" "$Browser" "--app=${URL}" "$INSTDIR\purvank.ico"
    CreateShortCut "$SMPROGRAMS\Purvank.lnk" "$Browser" "--app=${URL}" "$INSTDIR\purvank.ico"
  ${Else} ; no Edge or Chrome: open in the default browser
    WriteINIStr "$INSTDIR\Purvank.url" "InternetShortcut" "URL" "${URL}"
    CreateShortCut "$DESKTOP\Purvank.lnk" "$INSTDIR\Purvank.url" "" "$INSTDIR\purvank.ico"
    CreateShortCut "$SMPROGRAMS\Purvank.lnk" "$INSTDIR\Purvank.url" "" "$INSTDIR\purvank.ico"
  ${EndIf}
  WriteRegStr HKCU "${UN}" "DisplayName" "Purvank"
  WriteRegStr HKCU "${UN}" "DisplayIcon" "$INSTDIR\purvank.ico"
  WriteRegStr HKCU "${UN}" "DisplayVersion" "1.2"
  WriteRegStr HKCU "${UN}" "Publisher" "Purvank"
  WriteRegStr HKCU "${UN}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UN}" "NoModify" 1
  WriteRegDWORD HKCU "${UN}" "NoRepair" 1
SectionEnd
Section "Uninstall"
  Delete "$DESKTOP\Purvank.lnk"
  Delete "$SMPROGRAMS\Purvank.lnk"
  Delete "$INSTDIR\purvank.ico"
  Delete "$INSTDIR\Purvank.url"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${UN}"
SectionEnd
