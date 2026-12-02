/**
 * 全量接口冒烟脚本
 * 用法：node scripts/api-smoke.mjs [baseUrl]
 * 默认 baseUrl 为 http://127.0.0.1:3000/api
 */
const BASE = (process.argv[2] || 'http://127.0.0.1:3000/api').replace(/\/$/, '');

let passed = 0;
let failed = 0;
const failures = [];

async function call(method, path, { token, body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

async function check(name, method, path, options, expected = 200) {
  try {
    const { status, data } = await call(method, path, options);
    const expectedList = Array.isArray(expected) ? expected : [expected];
    const ok = expectedList.includes(status);
    if (ok) {
      passed += 1;
    } else {
      failed += 1;
      failures.push(`${name}: ${method} ${path} -> ${status}, expected ${expectedList.join('/')}`);
    }
    return { ok, status, data };
  } catch (error) {
    failed += 1;
    failures.push(`${name}: ${method} ${path} -> network error: ${error.message}`);
    return { ok: false, status: 0, data: null };
  }
}

const login = await call('POST', '/auth/login', {
  body: { username: 'user01', password: '123456', loginType: 'customer' },
});
const customerToken = login.data?.token;
const adminLogin = await call('POST', '/auth/login', {
  body: { username: 'admin', password: '123456', loginType: 'admin' },
});
const adminToken = adminLogin.data?.token;

console.log(`customer login: ${login.status}, admin login: ${adminLogin.status}`);
if (!customerToken || !adminToken) {
  console.error('登录失败，无法继续');
  process.exit(1);
}

// 公开接口
await check('商品列表', 'GET', '/products');
await check('商品详情', 'GET', '/products/1');
await check('商品评价', 'GET', '/products/1/reviews');
await check('店铺列表', 'GET', '/shops');
await check('店铺详情', 'GET', '/shops/1');
await check('分类列表', 'GET', '/categories');

// 用户接口
await check('用户资料', 'GET', '/user/profile', { token: customerToken });
await check('用户中心', 'GET', '/user/center', { token: customerToken });
await check('收藏列表', 'GET', '/user/favorites', { token: customerToken });
await check('订单列表', 'GET', '/user/orders', { token: customerToken });
await check('地址列表', 'GET', '/user/addresses', { token: customerToken });

// 购物车
await check('购物车列表', 'GET', '/cart', { token: customerToken });
const addCart = await check('加购', 'POST', '/cart/items', {
  token: customerToken,
  body: { productId: 1, count: 1 },
});
const cartItem = Array.isArray(addCart.data) ? addCart.data.find((i) => i.productId === 1) : null;
if (cartItem) {
  await check('修改购物车', 'PUT', `/cart/items/${cartItem.id}`, {
    token: customerToken,
    body: { count: 2 },
  });
  await check('删除购物车', 'DELETE', `/cart/items/${cartItem.id}`, { token: customerToken });
}

// 地址增删改查
const createdAddress = await check('新增地址', 'POST', '/user/addresses', {
  token: customerToken,
  body: {
    recipient: '接口测试',
    phone: '13800009999',
    province: '北京市',
    city: '朝阳区',
    district: '',
    detail: '测试路 1 号',
    isDefault: false,
  },
}, [200, 201]);
const addressId = createdAddress.data?.id;
if (addressId) {
  await check('修改地址', 'PUT', `/user/addresses/${addressId}`, {
    token: customerToken,
    body: {
      recipient: '接口测试改',
      phone: '13800009999',
      province: '北京市',
      city: '朝阳区',
      district: '',
      detail: '测试路 2 号',
      isDefault: true,
    },
  });
  await check('设默认地址', 'PUT', `/user/addresses/${addressId}/default`, { token: customerToken });
  await check('删除地址', 'DELETE', `/user/addresses/${addressId}`, { token: customerToken });
}

// 下单链路：地址 + 购物车商品 -> 创建订单 -> 查询详情 -> 取消订单
const orderAddress = await check('下单地址', 'POST', '/user/addresses', {
  token: customerToken,
  body: {
    recipient: '下单测试',
    phone: '13800008888',
    province: '浙江省',
    city: '杭州市',
    district: '西湖区',
    detail: '文三路 100 号',
    isDefault: true,
  },
}, [200, 201]);
if (orderAddress.data?.id) {
  const createdOrder = await check('创建订单', 'POST', '/user/orders', {
    token: customerToken,
    body: { addressId: orderAddress.data.id, items: [{ productId: 1, count: 2 }] },
  });
  const orderId = createdOrder.data?.orderId;
  if (orderId) {
    const detail = await check('订单详情', 'GET', `/user/orders/${orderId}`, { token: customerToken });
    const addr = detail.data?.address || {};
    if (detail.ok && (!addr.recipient || !addr.detail || !addr.province)) {
      failed += 1;
      failures.push('订单详情: 地址字段不完整');
    }
    await check('取消订单', 'PUT', `/user/orders/${orderId}/cancel`, { token: customerToken });
  }
  await check('删除下单地址', 'DELETE', `/user/addresses/${orderAddress.data.id}`, { token: customerToken });
}

// 管理端接口
await check('仪表盘', 'GET', '/admin/dashboard/overview', { token: adminToken });
await check('后台商品', 'GET', '/admin/products', { token: adminToken });
await check('后台分类', 'GET', '/admin/categories', { token: adminToken });
await check('后台店铺', 'GET', '/admin/shops', { token: adminToken });
await check('后台订单', 'GET', '/admin/orders', { token: adminToken });
await check('后台库存', 'GET', '/admin/inventory', { token: adminToken });
await check('库存预警', 'GET', '/admin/inventory/warnings', { token: adminToken });
await check('后台用户', 'GET', '/admin/users', { token: adminToken });
await check('角色列表', 'GET', '/admin/roles', { token: adminToken });
await check('消息列表', 'GET', '/admin/messages', { token: adminToken });
await check('后台资料', 'GET', '/admin/profile', { token: adminToken });

console.log(`\npassed=${passed} failed=${failed}`);
if (failures.length) {
  console.log('\n失败明细：');
  failures.forEach((f) => console.log(`- ${f}`));
  process.exit(1);
}
