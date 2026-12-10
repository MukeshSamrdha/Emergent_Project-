import { pathToFileURL } from 'node:url';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { logger } from '../config/logger.js';
import { ROLES } from '../constants/roles.js';
import { Organization } from '../models/Organization.js';
import { User } from '../models/User.js';
import { Category } from '../models/Category.js';
import { Product } from '../models/Product.js';
import { Supplier } from '../models/Supplier.js';
import { SupplierProduct } from '../models/SupplierProduct.js';
import { Customer } from '../models/Customer.js';
import { hashPassword } from '../services/authService.js';
import * as productService from '../services/productService.js';
import * as orderService from '../services/orderService.js';
import * as procurementService from '../services/procurementService.js';
import * as financeService from '../services/financeService.js';
import * as shipmentService from '../services/shipmentService.js';

const DEMO_PASSWORD = 'DemoUser@2026!';

const APEX_PRODUCTS = [
  { name: '9W LED Bulb Cool White', sku: 'LED-9W', cat: 'Lighting', buy: 45, sell: 85, stock: 15, reorder: 25, safety: 10 },
  { name: '1200mm High-Speed Ceiling Fan', sku: 'FAN-1200', cat: 'Fans', buy: 950, sell: 1490, stock: 8, reorder: 15, safety: 5 },
  { name: '6A Modular One-Way Switch', sku: 'SW-6A', cat: 'Switchgear', buy: 18, sell: 35, stock: 120, reorder: 40, safety: 15 },
  { name: '18W LED Batten Tube Light', sku: 'LED-18W-BTN', cat: 'Lighting', buy: 110, sell: 195, stock: 60, reorder: 20, safety: 10 },
  { name: '24W LED Panel Light Round', sku: 'LED-24W-PNL', cat: 'Lighting', buy: 210, sell: 360, stock: 42, reorder: 15, safety: 5 },
  { name: '12W Smart Wi-Fi LED Bulb', sku: 'LED-12W-SMT', cat: 'Lighting', buy: 280, sell: 499, stock: 30, reorder: 10, safety: 5 },
  { name: '50W LED Flood Light IP66', sku: 'LED-50W-FLD', cat: 'Lighting', buy: 520, sell: 890, stock: 18, reorder: 10, safety: 5 },
  { name: '100W LED Street Light', sku: 'LED-100W-STR', cat: 'Lighting', buy: 1150, sell: 1850, stock: 12, reorder: 8, safety: 4 },
  { name: '400mm Pedestal Fan', sku: 'FAN-PED-400', cat: 'Fans', buy: 1250, sell: 1990, stock: 22, reorder: 10, safety: 5 },
  { name: '200mm Exhaust Fan', sku: 'FAN-EXH-200', cat: 'Fans', buy: 680, sell: 1120, stock: 28, reorder: 10, safety: 5 },
  { name: '16A Power Socket with Shutter', sku: 'SW-16A-SCK', cat: 'Switchgear', buy: 65, sell: 115, stock: 85, reorder: 25, safety: 10 },
  { name: '6M Modular Switch Plate', sku: 'SW-PLT-6M', cat: 'Switchgear', buy: 75, sell: 135, stock: 95, reorder: 30, safety: 10 },
  { name: '32A DP MCB Isolator', sku: 'MCB-32A-DP', cat: 'Protection', buy: 240, sell: 410, stock: 45, reorder: 15, safety: 5 },
  { name: '16A SP MCB C-Curve', sku: 'MCB-16A-SP', cat: 'Protection', buy: 95, sell: 170, stock: 140, reorder: 35, safety: 10 },
  { name: '40A 30mA RCCB 2-Pole', sku: 'RCCB-40A-2P', cat: 'Protection', buy: 980, sell: 1580, stock: 20, reorder: 10, safety: 4 },
  { name: '8-Way SPN Distribution Board', sku: 'DB-8W-SPN', cat: 'Protection', buy: 720, sell: 1200, stock: 16, reorder: 8, safety: 4 },
  { name: '1.5 Sq.mm FR PVC Wire 90m', sku: 'WIR-15-90M', cat: 'Cables', buy: 1050, sell: 1590, stock: 40, reorder: 15, safety: 5 },
  { name: '2.5 Sq.mm FR PVC Wire 90m', sku: 'WIR-25-90M', cat: 'Cables', buy: 1650, sell: 2450, stock: 34, reorder: 12, safety: 5 },
  { name: '4.0 Sq.mm FR PVC Wire 90m', sku: 'WIR-40-90M', cat: 'Cables', buy: 2480, sell: 3650, stock: 19, reorder: 10, safety: 4 },
  { name: '1.0 Sq.mm 3-Core Flexible Cable', sku: 'WIR-10-3C', cat: 'Cables', buy: 1850, sell: 2790, stock: 14, reorder: 8, safety: 4 },
  { name: '20mm Heavy PVC Conduit Pipe', sku: 'CND-20MM', cat: 'Conduits', buy: 38, sell: 68, stock: 300, reorder: 80, safety: 20 },
  { name: '25mm Heavy PVC Conduit Pipe', sku: 'CND-25MM', cat: 'Conduits', buy: 52, sell: 92, stock: 240, reorder: 60, safety: 20 },
  { name: 'Digital Voltage Stabilizer 4kVA', sku: 'STB-4KVA', cat: 'Power', buy: 3400, sell: 5200, stock: 9, reorder: 6, safety: 3 },
  { name: '1kVA Pure Sine Wave Inverter', sku: 'INV-1KVA', cat: 'Power', buy: 4200, sell: 6400, stock: 11, reorder: 5, safety: 2 },
  { name: '150Ah Tubular Inverter Battery', sku: 'BAT-150AH', cat: 'Power', buy: 8900, sell: 12900, stock: 7, reorder: 5, safety: 2 },
  { name: '25L Storage Water Heater', sku: 'APP-GYSR-25L', cat: 'Appliances', buy: 4800, sell: 7200, stock: 10, reorder: 5, safety: 2 },
  { name: '1000W Dry Electric Iron', sku: 'APP-IRN-1KW', cat: 'Appliances', buy: 460, sell: 790, stock: 32, reorder: 12, safety: 5 },
  { name: '4-Socket Spike Guard 2m', sku: 'ACC-SPK-4S', cat: 'Accessories', buy: 190, sell: 340, stock: 65, reorder: 20, safety: 10 },
  { name: 'PVC Insulation Tape Pack of 10', sku: 'ACC-TAPE-10', cat: 'Accessories', buy: 85, sell: 150, stock: 110, reorder: 30, safety: 10 },
  { name: 'LED Emergency Rechargeable Lantern', sku: 'LED-EMR-01', cat: 'Lighting', buy: 380, sell: 650, stock: 24, reorder: 10, safety: 5 },
  { name: '36W Commercial LED Downlight', sku: 'LED-36W-DN', cat: 'Lighting', buy: 410, sell: 720, stock: 20, reorder: 10, safety: 4 },
  { name: 'Fan Regulator 5-Step Modular', sku: 'SW-REG-5S', cat: 'Switchgear', buy: 130, sell: 230, stock: 55, reorder: 20, safety: 5 },
];

async function seedTenant({
  orgName,
  slug,
  emailDomain,
  skuPrefix,
  passwordHash,
  productTemplates,
}) {
  const org = await Organization.create({
    name: orgName,
    slug,
    businessType: 'WHOLESALE_DISTRIBUTION',
    taxId: `29AABCS${Math.floor(1000 + Math.random() * 8999)}F1Z5`,
    currency: 'INR',
    onboardingCompleted: true,
    settings: { defaultTaxRate: 18, warehouses: ['MAIN', 'WEST'] },
  });

  const owner = await User.create({
    organizationId: org._id,
    roleName: ROLES.BUSINESS_OWNER,
    firstName: 'Aarav',
    lastName: 'Mehta',
    email: `owner@${emailDomain}`,
    passwordHash,
    emailVerified: true,
    status: 'ACTIVE',
  });

  const invMgr = await User.create({
    organizationId: org._id,
    roleName: ROLES.INVENTORY_MANAGER,
    firstName: 'Priya',
    lastName: 'Nair',
    email: `inventory@${emailDomain}`,
    passwordHash,
    emailVerified: true,
    status: 'ACTIVE',
  });

  await User.create([
    {
      organizationId: org._id,
      roleName: ROLES.PROCUREMENT_MANAGER,
      firstName: 'Rohan',
      lastName: 'Desai',
      email: `procurement@${emailDomain}`,
      passwordHash,
      emailVerified: true,
      status: 'ACTIVE',
    },
    {
      organizationId: org._id,
      roleName: ROLES.FINANCE_MANAGER,
      firstName: 'Neha',
      lastName: 'Kapoor',
      email: `finance@${emailDomain}`,
      passwordHash,
      emailVerified: true,
      status: 'ACTIVE',
    },
    {
      organizationId: org._id,
      roleName: ROLES.SALES_EMPLOYEE,
      firstName: 'Vikram',
      lastName: 'Joshi',
      email: `sales@${emailDomain}`,
      passwordHash,
      emailVerified: true,
      status: 'ACTIVE',
    },
    {
      organizationId: org._id,
      roleName: ROLES.WAREHOUSE_EMPLOYEE,
      firstName: 'Suresh',
      lastName: 'Rao',
      email: `warehouse@${emailDomain}`,
      passwordHash,
      emailVerified: true,
      status: 'ACTIVE',
    },
  ]);

  const ownerAuth = { userId: owner._id, role: owner.roleName, organizationId: org._id };

  // Categories
  const categoryNames = [...new Set(productTemplates.map((p) => p.cat))];
  const catMap = new Map();
  for (const catName of categoryNames) {
    const cat = await Category.create({
      organizationId: org._id,
      name: catName,
      slug: catName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    });
    catMap.set(catName, cat._id);
  }

  // Suppliers
  const sup1 = await Supplier.create({
    organizationId: org._id,
    name: 'Karan Shah',
    companyName: `${orgName.split(' ')[0]} Prime Luminaires`,
    email: `orders@primeluminaires.test`,
    reliabilityScore: 94,
    averageLeadTimeDays: 3,
    totalOrdersCount: 18,
    onTimeOrdersCount: 17,
  });
  const sup2 = await Supplier.create({
    organizationId: org._id,
    name: 'Deepak Verma',
    companyName: 'National Electro Wholesale',
    email: `sales@nationalelectro.test`,
    reliabilityScore: 81,
    averageLeadTimeDays: 6,
    totalOrdersCount: 12,
    onTimeOrdersCount: 10,
  });
  const sup3 = await Supplier.create({
    organizationId: org._id,
    name: 'Ananya Iyer',
    companyName: 'Southern Switchgear Corp',
    email: `supply@southernswitchgear.test`,
    reliabilityScore: 89,
    averageLeadTimeDays: 4,
    totalOrdersCount: 15,
    onTimeOrdersCount: 13,
  });

  await User.create({
    organizationId: org._id,
    roleName: ROLES.SUPPLIER,
    firstName: 'Karan',
    lastName: 'Shah',
    email: `supplier@${emailDomain}`,
    passwordHash,
    emailVerified: true,
    linkedSupplierId: sup1._id,
    status: 'ACTIVE',
  });

  // Customers
  const cust1 = await Customer.create({
    organizationId: org._id,
    name: 'Ramesh Gupta',
    companyName: 'Kiran Retail Mart',
    email: `kiran@${emailDomain}`,
    creditLimit: 250000,
    rating: 5,
  });
  const cust2 = await Customer.create({
    organizationId: org._id,
    name: 'Meera Patel',
    companyName: 'City Builders & Electricals',
    email: `citybuilders@${emailDomain}`,
    creditLimit: 400000,
    rating: 4,
  });

  await User.create({
    organizationId: org._id,
    roleName: ROLES.RETAILER,
    firstName: 'Ramesh',
    lastName: 'Gupta',
    email: `retailer@${emailDomain}`,
    passwordHash,
    emailVerified: true,
    linkedCustomerId: cust1._id,
    status: 'ACTIVE',
  });

  // 32 Products + Opening Inventory + SupplierProduct mappings
  const createdProducts = [];
  for (const tpl of productTemplates) {
    const sku = skuPrefix ? `${skuPrefix}-${tpl.sku}` : tpl.sku;
    const prod = await productService.createProduct(
      org._id,
      {
        categoryId: catMap.get(tpl.cat),
        name: tpl.name,
        sku,
        purchasePrice: tpl.buy,
        sellingPrice: tpl.sell,
        taxRate: 18,
        reorderThreshold: tpl.reorder,
        safetyStock: tpl.safety,
        preferredSupplierId: sup1._id,
        initialStock: tpl.stock,
      },
      ownerAuth,
    );
    createdProducts.push(prod);

    await SupplierProduct.create([
      {
        organizationId: org._id,
        supplierId: sup1._id,
        productId: prod._id,
        unitCost: tpl.buy,
        moq: 10,
        leadTimeDays: 3,
        isPreferred: true,
      },
      {
        organizationId: org._id,
        supplierId: sup2._id,
        productId: prod._id,
        unitCost: Math.max(1, Math.round(tpl.buy * 0.96)),
        moq: 25,
        leadTimeDays: 6,
      },
      {
        organizationId: org._id,
        supplierId: sup3._id,
        productId: prod._id,
        unitCost: Math.round(tpl.buy * 1.03),
        moq: 5,
        leadTimeDays: 4,
      },
    ]);
  }

  // Historical Purchase Order (received)
  const histPo = await procurementService.createPurchaseOrder(
    org._id,
    {
      supplierId: sup1._id,
      items: [{ productId: createdProducts[2]._id, quantity: 30 }],
      notes: 'Monthly replenishment batch',
    },
    ownerAuth,
  );
  await procurementService.submitPurchaseOrder(org._id, histPo._id, ownerAuth);
  await procurementService.approvePurchaseOrder(org._id, histPo._id, ownerAuth);
  await procurementService.receivePurchaseOrderGoods(
    org._id,
    histPo._id,
    [{ productId: createdProducts[2]._id, quantity: 30 }],
    ownerAuth,
  );

  // Historical Delivered & Paid Order
  const { order: ord1 } = await orderService.createOrder(
    org._id,
    {
      customerId: cust1._id,
      submitImmediately: true,
      items: [
        { productId: createdProducts[3]._id, quantity: 10 },
        { productId: createdProducts[2]._id, quantity: 20 },
      ],
    },
    ownerAuth,
  );
  await orderService.transitionOrderStatus(org._id, ord1._id, { targetStatus: 'VALIDATED' }, ownerAuth);
  await orderService.transitionOrderStatus(org._id, ord1._id, { targetStatus: 'APPROVED' }, ownerAuth);
  const shp1 = await shipmentService.createShipment(
    org._id,
    { orderId: ord1._id, driverName: 'Mahesh', vehicleNumber: 'MH-12-XY-4411', dispatchImmediately: true },
    ownerAuth,
  );
  await shipmentService.updateShipmentStatus(org._id, shp1._id, { status: 'DELIVERED' }, ownerAuth);
  const inv1 = await financeService.createInvoiceFromOrder(org._id, ord1._id, {}, ownerAuth);
  await financeService.recordManualPayment(
    org._id,
    { invoiceId: inv1._id, amount: inv1.totalAmount, method: 'BANK_TRANSFER', referenceNumber: 'UTR-SEED-001' },
    ownerAuth,
    `seed_pay_${slug}_1`,
  );

  // Historical Overdue Invoice Order (for Finance Agent / Dashboard demo)
  const { order: ord2 } = await orderService.createOrder(
    org._id,
    {
      customerId: cust2._id,
      submitImmediately: true,
      items: [{ productId: createdProducts[16]._id, quantity: 5 }],
    },
    ownerAuth,
  );
  await orderService.transitionOrderStatus(org._id, ord2._id, { targetStatus: 'VALIDATED' }, ownerAuth);
  await orderService.transitionOrderStatus(org._id, ord2._id, { targetStatus: 'APPROVED' }, ownerAuth);
  const pastDue = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
  await financeService.createInvoiceFromOrder(org._id, ord2._id, { dueDate: pastDue }, ownerAuth);

  return { org, owner, invMgr, productsCount: createdProducts.length };
}

export async function seedDatabase({ reset = false } = {}) {
  if (reset) {
    await Promise.all([
      Organization.deleteMany({}),
      User.deleteMany({}),
      Category.deleteMany({}),
      Product.deleteMany({}),
      Supplier.deleteMany({}),
      SupplierProduct.deleteMany({}),
      Customer.deleteMany({}),
    ]);
  }

  const existingSuperAdmin = await User.findOne({ email: 'superadmin@stockpilot.local' }).lean();
  if (existingSuperAdmin) {
    logger.info('Seed skipped: superadmin@stockpilot.local already exists');
    return { skipped: true };
  }

  const passwordHash = await hashPassword(DEMO_PASSWORD);

  await User.create({
    organizationId: null,
    roleName: ROLES.SUPER_ADMIN,
    firstName: 'Platform',
    lastName: 'SuperAdmin',
    email: 'superadmin@stockpilot.local',
    passwordHash,
    emailVerified: true,
    status: 'ACTIVE',
  });

  const apex = await seedTenant({
    orgName: 'Apex Electricals & Supplies Pvt Ltd',
    slug: 'apex-electricals',
    emailDomain: 'apex.stockpilot.local',
    skuPrefix: '',
    passwordHash,
    productTemplates: APEX_PRODUCTS,
  });

  const metro = await seedTenant({
    orgName: 'Metro Hardware & Distributors',
    slug: 'metro-hardware',
    emailDomain: 'metro.stockpilot.local',
    skuPrefix: 'MTR',
    passwordHash,
    productTemplates: APEX_PRODUCTS,
  });

  return {
    skipped: false,
    demoPassword: DEMO_PASSWORD,
    superAdmin: 'superadmin@stockpilot.local',
    tenants: [
      { name: apex.org.name, owner: 'owner@apex.stockpilot.local', products: apex.productsCount },
      { name: metro.org.name, owner: 'owner@metro.stockpilot.local', products: metro.productsCount },
    ],
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  (async () => {
    const conn = await connectDatabase();
    if (!conn.connected) {
      logger.error('Cannot run seed script: MongoDB is not reachable');
      process.exit(1);
    }
    const summary = await seedDatabase({ reset: process.argv.includes('--reset') });
    logger.info({ summary }, 'Seed completed');
    await disconnectDatabase();
    process.exit(0);
  })();
}
