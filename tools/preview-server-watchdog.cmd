@echo off
title Preview server watchdog
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0preview-server-watchdog.ps1"
