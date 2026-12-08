// 集中定義資料表欄位、公開函式權限與共用設定。

var SHEETS = {
  Settings: ['key', 'valueJson', 'updatedBy', 'householdId', 'updatedAt', 'version'],

  Members: [
    'memberId',
    'principalRef',
    'displayName',
    'role',
    'status',
    'householdId',
    'createdAt',
    'updatedAt',
    'version',
    'updatedBy'
  ],

  Products: [
    'productId',
    'name',
    'brand',
    'model',
    'barcode',
    'category',
    'unit',
    'minQuantity',
    'archived',
    'householdId',
    'createdAt',
    'updatedAt',
    'version',
    'updatedBy'
  ],

  Batches: [
    'batchId',
    'productId',
    'quantity',
    'expiryDate',
    'locationId',
    'purchaseDate',
    'householdId',
    'createdAt',
    'updatedAt',
    'version',
    'updatedBy'
  ],

  StockMovements: [
    'movementId',
    'batchId',
    'productId',
    'type',
    'quantity',
    'requestId',
    'actorId',
    'reversesId',
    'operationId',
    'createdAt',
    'householdId'
  ],

  ShoppingItems: [
    'shoppingId',
    'productId',
    'requestedName',
    'quantity',
    'unit',
    'sourceType',
    'status',
    'assigneeId',
    'receiptId',
    'householdId',
    'createdAt',
    'updatedAt',
    'version',
    'updatedBy'
  ],

  Tasks: [
    'taskId',
    'title',
    'taskType',
    'sourceId',
    'dueDate',
    'assigneeId',
    'status',
    'recurrenceRule',
    'householdId',
    'createdAt',
    'updatedAt',
    'version',
    'updatedBy'
  ],

  Assets: [
    'assetId',
    'productId',
    'name',
    'locationId',
    'warrantyEndDate',
    'nextMaintenanceDate',
    'intervalMonths',
    'householdId',
    'createdAt',
    'updatedAt',
    'version',
    'updatedBy'
  ],

  MaintenanceLogs: [
    'logId',
    'assetId',
    'taskId',
    'completedDate',
    'note',
    'actorId',
    'householdId',
    'createdAt',
    'updatedAt',
    'version',
    'updatedBy'
  ],

  AuditLog: [
    'operationId',
    'requestId',
    'actorId',
    'fnName',
    'entityType',
    'entityId',
    'action',
    'beforeJson',
    'afterJson',
    'resultJson',
    'status',
    'errorCode',
    'time',
    'householdId',
    'createdAt',
    'updatedAt',
    'version',
    'updatedBy'
  ]
};

var API_REGISTRY = {
  getBootstrap: {
    role: 'member',
    write: false
  },

  adminUpdateSettings: {
    role: 'admin',
    write: true
  }
};

var INCLUDE_NAMES = [
  'Styles',
  'ClientCore',
  'ApiClient',
  'App',
  'ViewHome',
  'ViewInventory',
  'ViewIntake',
  'ViewShopping',
  'ViewTasks',
  'ViewAssets',
  'ViewAdmin'
];

var DATE_COLUMNS = ['expiryDate', 'purchaseDate', 'dueDate', 'warrantyEndDate',
  'nextMaintenanceDate', 'completedDate'];
var DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash'; // Verify model availability before class.
var REVERSIBLE = ['confirmIntake', 'consumeBatch', 'discardBatch', 'adjustBatch'];

API_REGISTRY.listProducts = {
  role: 'member',
  write: false
};

API_REGISTRY.getProduct = {
  role: 'member',
  write: false
};

API_REGISTRY.updateProduct = {
  role: 'member',
  write: true
};

API_REGISTRY.archiveProduct = {
  role: 'member',
  write: true
};

API_REGISTRY.updateBatch = {
  role: 'member',
  write: true
};

API_REGISTRY.confirmIntake = {
  role: 'member',
  write: true
};

API_REGISTRY.consumeBatch = {
  role: 'member',
  write: true
};

API_REGISTRY.discardBatch = {
  role: 'member',
  write: true
};

API_REGISTRY.adjustBatch = {
  role: 'member',
  write: true
};

API_REGISTRY.getHome = {
  role: 'member',
  write: false
};

API_REGISTRY.listShopping = {
  role: 'member',
  write: false
};

API_REGISTRY.createShopping = {
  role: 'member',
  write: true
};

API_REGISTRY.claimShopping = {
  role: 'member',
  write: true
};

API_REGISTRY.unclaimShopping = {
  role: 'member',
  write: true
};

API_REGISTRY.cancelShopping = {
  role: 'member',
  write: true
};

API_REGISTRY.confirmPurchase = {
  role: 'member',
  write: true
};

API_REGISTRY.parseImageDraft = {
  role: 'member',
  write: false
};

API_REGISTRY.lookupBarcode = {
  role: 'member',
  write: false
};

API_REGISTRY.listTasks = {
  role: 'member',
  write: false
};

API_REGISTRY.createTask = {
  role: 'member',
  write: true
};

API_REGISTRY.claimTask = {
  role: 'member',
  write: true
};

API_REGISTRY.completeTask = {
  role: 'member',
  write: true
};

API_REGISTRY.rescheduleTask = {
  role: 'member',
  write: true
};

API_REGISTRY.cancelTask = {
  role: 'member',
  write: true
};

API_REGISTRY.reopenTask = {
  role: 'member',
  write: true
};

API_REGISTRY.listAssets = {
  role: 'member',
  write: false
};

API_REGISTRY.saveAsset = {
  role: 'member',
  write: true
};

API_REGISTRY.completeMaintenance = {
  role: 'member',
  write: true
};

API_REGISTRY.adminListMembers = {
  role: 'admin',
  write: false
};

API_REGISTRY.getAppUrls = {
  role: 'admin',
  write: false
};

API_REGISTRY.adminUpdateMember = {
  role: 'admin',
  write: true
};

API_REGISTRY.adminSyncSharing = {
  role: 'admin',
  write: true
};

API_REGISTRY.listAudit = {
  role: 'member',
  write: false
};

API_REGISTRY.reverseOperation = {
  role: 'member',
  write: true
};
