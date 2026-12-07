@echo off
rem Rebuilds all logo assets (SVG + PNG) from render.cs
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0build.ps1"
pause
