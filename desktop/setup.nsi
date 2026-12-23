Unicode true
RequestExecutionLevel user
!include "MUI2.nsh"
!include "x64.nsh"
!include "LogicLib.nsh"
!define PRODUCT "SmartScan ${VERSION} Full Offline"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\SmartScan-${VERSION}"
Name "${PRODUCT}"
OutFile "..\dist\SmartScan-${VERSION}-Windows-x64-Full-Offline-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\SmartScan-${VERSION}"
SetCompressor /SOLID lzma
CRCCheck force
Icon "..\build\SmartScan\resources\app\icon.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\SmartScan.exe"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "THIRD_PARTY_LICENSES.txt"
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function .onInit
 ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "This package requires 64-bit Windows." /SD IDOK
    Abort
 ${EndIf}
FunctionEnd

Section "SmartScan with English, Arabic and French OCR" Required
 SectionIn RO
 IfFileExists "$INSTDIR\*.*" 0 empty
 MessageBox MB_ICONSTOP "Choose a new empty folder. Close SmartScan and uninstall this build before repairing it. Your library is kept." /SD IDOK
 Abort
 empty:
 SetOutPath "$INSTDIR"
 File /r "..\build\SmartScan\*.*"
 WriteUninstaller "$INSTDIR\Uninstall.exe"
 WriteRegStr HKCU "${KEY}" "DisplayName" "${PRODUCT}"
 WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
 WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
 WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
 WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\SmartScan.exe"
SectionEnd
Section "Start Menu shortcut"
 CreateShortcut "$SMPROGRAMS\${PRODUCT}.lnk" "$INSTDIR\SmartScan.exe"
SectionEnd
Section "Desktop shortcut"
 CreateShortcut "$DESKTOP\${PRODUCT}.lnk" "$INSTDIR\SmartScan.exe"
SectionEnd
Section "Uninstall"
 Delete "$INSTDIR\SmartScan.exe"
 IfFileExists "$INSTDIR\SmartScan.exe" 0 closed
 MessageBox MB_ICONSTOP "Close SmartScan before uninstalling." /SD IDOK
 Abort
 closed:
 !include "..\build\remove.nsh"
 Delete "$SMPROGRAMS\${PRODUCT}.lnk"
 Delete "$DESKTOP\${PRODUCT}.lnk"
 DeleteRegKey HKCU "${KEY}"
 Delete "$INSTDIR\Uninstall.exe"
 RMDir "$INSTDIR"
SectionEnd
