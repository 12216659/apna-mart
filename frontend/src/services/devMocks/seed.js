// DEV-ONLY test accounts for the mock backend. Not real credentials; never used by a real server.
// Log in with username (or phone) + DEV_PASSWORD to check each role's navigator.
export const DEV_PASSWORD = 'Test@1234';

export const SEED_USERS = [
  { username: 'customer_dev', fullName: 'Dev Customer', phone: '+919000000001', role: 'customer', approvalStatus: 'approved' },
  { username: 'shop_dev', fullName: 'Dev Shopkeeper', phone: '+919000000002', role: 'shopkeeper', approvalStatus: 'approved', storeId: 'st_dev2' }, // owns Fresh Mart
  { username: 'shop_pending', fullName: 'Pending Shopkeeper', phone: '+919000000003', role: 'shopkeeper', approvalStatus: 'pending' },
  { username: 'rider_dev', fullName: 'Dev Rider', phone: '+919000000004', role: 'delivery', approvalStatus: 'approved' },
  { username: 'admin_dev', fullName: 'Dev Admin', phone: '+919000000005', role: 'admin', approvalStatus: 'approved' },
  { username: 'rider_pending', fullName: 'Pending Rider', phone: '+919000000006', role: 'delivery', approvalStatus: 'pending' }, // F10 approvals queue
];
