# Test script for Gambitafood API
$baseUrl = "http://localhost:5000/api"

Write-Host "`n=== Testing Gambitafood Backend ===" -ForegroundColor Cyan

# Test 1: Add Menu Item
Write-Host "`n1. Testing Menu Item Creation..." -ForegroundColor Yellow
$menuItem = @{
    name = "Shawarma Poulet"
    type = "shawarma"
    price = 35
    ingredients = @("Poulet", "Tomate", "Oignon", "Sauce Blanche")
} | ConvertTo-Json

try {
    $menuResponse = Invoke-RestMethod -Uri "$baseUrl/menu" -Method Post -Body $menuItem -ContentType "application/json"
    Write-Host "✅ Menu Item Created: $($menuResponse.name) - $($menuResponse.price) DH" -ForegroundColor Green
    Write-Host "   ID: $($menuResponse._id)" -ForegroundColor Gray
} catch {
    Write-Host "❌ Failed to create menu item: $_" -ForegroundColor Red
}

Start-Sleep -Seconds 2

# Test 2: Add User
Write-Host "`n2. Testing User Creation..." -ForegroundColor Yellow
$user = @{
    username = "serveur1"
    password = "password123"
    role = "serveur"
    name = "Ahmed El Fassi"
    phone = "0612345678"
    address = "Casablanca"
} | ConvertTo-Json

try {
    $userResponse = Invoke-RestMethod -Uri "$baseUrl/users" -Method Post -Body $user -ContentType "application/json"
    Write-Host "✅ User Created: $($userResponse.name) - Role: $($userResponse.role)" -ForegroundColor Green
    Write-Host "   ID: $($userResponse._id)" -ForegroundColor Gray
    $userId = $userResponse._id
} catch {
    Write-Host "❌ Failed to create user: $_" -ForegroundColor Red
}

Start-Sleep -Seconds 2

# Test 3: Create Order
Write-Host "`n3. Testing Order Creation..." -ForegroundColor Yellow
$order = @{
    tableId = 5
    serveurId = "test123"
    serveurName = "Ahmed El Fassi"
    items = @(
        @{
            menuItemId = "item001"
            quantity = 2
            price = 35
            hasExtras = $false
            extras = ""
            selectedAddons = @()
            paidAddons = @()
        }
    )
    ticketNumber = 101
    status = "pending"
    total = 70
    type = "dine-in"
} | ConvertTo-Json -Depth 10

try {
    $orderResponse = Invoke-RestMethod -Uri "$baseUrl/orders" -Method Post -Body $order -ContentType "application/json"
    Write-Host "✅ Order Created: Table $($orderResponse.tableId) - Total: $($orderResponse.total) DH" -ForegroundColor Green
    Write-Host "   ID: $($orderResponse._id)" -ForegroundColor Gray
    Write-Host "   Status: $($orderResponse.status)" -ForegroundColor Gray
    $orderId = $orderResponse._id
} catch {
    Write-Host "❌ Failed to create order: $_" -ForegroundColor Red
}

Start-Sleep -Seconds 2

# Test 4: Update Order to Paid (should sync to Google Sheets)
Write-Host "`n4. Testing Order Payment (Google Sheets Sync)..." -ForegroundColor Yellow
if ($orderId) {
    $updateOrder = @{
        status = "paid"
    } | ConvertTo-Json

    try {
        $paidOrderResponse = Invoke-RestMethod -Uri "$baseUrl/orders/$orderId" -Method Patch -Body $updateOrder -ContentType "application/json"
        Write-Host "✅ Order Paid: $($paidOrderResponse._id)" -ForegroundColor Green
        Write-Host "   Status: $($paidOrderResponse.status)" -ForegroundColor Green
        Write-Host "   🔄 Should be synced to Google Sheets now!" -ForegroundColor Cyan
    } catch {
        Write-Host "❌ Failed to update order: $_" -ForegroundColor Red
    }
}

Start-Sleep -Seconds 2

# Test 5: Get all data
Write-Host "`n5. Verifying Data..." -ForegroundColor Yellow

try {
    $allMenuItems = Invoke-RestMethod -Uri "$baseUrl/menu" -Method Get
    Write-Host "✅ Total Menu Items in DB: $($allMenuItems.Count)" -ForegroundColor Green
} catch {
    Write-Host "❌ Failed to get menu items" -ForegroundColor Red
}

try {
    $allUsers = Invoke-RestMethod -Uri "$baseUrl/users" -Method Get
    Write-Host "✅ Total Users in DB: $($allUsers.Count)" -ForegroundColor Green
} catch {
    Write-Host "❌ Failed to get users" -ForegroundColor Red
}

try {
    $allOrders = Invoke-RestMethod -Uri "$baseUrl/orders" -Method Get
    Write-Host "✅ Total Orders in DB: $($allOrders.Count)" -ForegroundColor Green
    $paidOrders = $allOrders | Where-Object { $_.status -eq "paid" }
    Write-Host "   - Paid Orders (synced to Sheets): $($paidOrders.Count)" -ForegroundColor Cyan
    Write-Host "   - Pending Orders: $($allOrders.Count - $paidOrders.Count)" -ForegroundColor Yellow
} catch {
    Write-Host "❌ Failed to get orders" -ForegroundColor Red
}

Write-Host "`n=== Test Complete ===" -ForegroundColor Cyan
Write-Host "`nCheck your Google Sheet to verify the data!" -ForegroundColor Green
Write-Host "URL: https://docs.google.com/spreadsheets/d/$($env:GOOGLE_SHEET_ID)" -ForegroundColor Blue
