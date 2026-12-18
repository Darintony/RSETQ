import { useEffect, useState } from 'react';
import { api } from '../../services/api';
import type { Shop } from '../../types';

export function useManagedShop() {
  const [shops, setShops] = useState<Shop[]>([]);
  const [shopId, setShopId] = useState<string>(() => localStorage.getItem('rsetq_active_shop_id') || '');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get<{ shops: Shop[] }>('/shops/my-shops')
      .then((res) => {
        setShops(res.shops);
        if (res.shops.length > 0) {
          const exists = res.shops.some((s) => s.id === shopId);
          if (!exists) {
            setShopId(res.shops[0].id);
            localStorage.setItem('rsetq_active_shop_id', res.shops[0].id);
          }
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const selectShop = (id: string) => {
    setShopId(id);
    localStorage.setItem('rsetq_active_shop_id', id);
  };

  const activeShop = shops.find((s) => s.id === shopId) || shops[0] || null;
  return { shops, shopId: activeShop?.id || '', activeShop, selectShop, loading };
}
