# AI Trading Platform - Start Backend
Write-Host "Starting Docker (PostgreSQL + Redis)..." -ForegroundColor Cyan
docker-compose up -d

Write-Host "Waiting for databases to be healthy..." -ForegroundColor Yellow
Start-Sleep -Seconds 5

Write-Host "Starting FastAPI backend on http://localhost:8000 ..." -ForegroundColor Green
Set-Location backend
 = 'utf-8'
& "venv\Scripts\uvicorn.exe" main:app --reload --host 0.0.0.0 --port 8000
