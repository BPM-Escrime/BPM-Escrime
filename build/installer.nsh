; Installeur NSIS (electron-builder, mode assisté) — inclus via build.nsis.include.
;
; Mise à jour silencieuse : une installation existante (HKCU ou HKLM, une seule)
; → aucun assistant. Même dossier, même mode (utilisateur / tous). Seule
; l'élévation UAC reste pour une installation « tous les utilisateurs ».
; L'application redémarre en fin d'installation (--updated).
; Première installation, ou deux installations présentes : assistant normal.
; Forcer l'assistant sur une mise à jour : Setup.exe /wizard

; Pas de variable dans la passe du désinstalleur (avertissement 6001 = erreur)
!ifndef BUILD_UNINSTALLER
  Var bpmSilentUpgrade
!endif

!macro customInit
  StrCpy $bpmSilentUpgrade "0"
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/wizard" $R1
  ${If} ${Errors}
    ${If} $hasPerUserInstallation != $hasPerMachineInstallation
      StrCpy $bpmSilentUpgrade "1"
      SetSilent silent
    ${EndIf}
  ${EndIf}
!macroend

!macro customInstall
  ; Lancement par l'utilisateur courant (jamais en administrateur).
  ; --force-run : electron-builder relance déjà l'application.
  ${If} $bpmSilentUpgrade == "1"
  ${AndIfNot} ${isForceRun}
    HideWindow
    ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "--updated"
  ${EndIf}
!macroend
