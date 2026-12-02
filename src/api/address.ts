import { getData, postData, putData, deleteData } from '@/api/request';
import type { Address, AddressPayload } from '@/types/order';

export const fetchAddresses = (): Promise<Address[]> => {
  return getData<Address[]>('/user/addresses');
};

export const createAddress = (payload: AddressPayload): Promise<Address> => {
  return postData<Address>('/user/addresses', payload);
};

export const updateAddress = (id: number, payload: AddressPayload): Promise<Address> => {
  return putData<Address>(`/user/addresses/${id}`, payload);
};

export const deleteAddress = (id: number): Promise<void> => {
  return deleteData<void>(`/user/addresses/${id}`);
};

export const setDefaultAddress = (id: number): Promise<void> => {
  return putData<void>(`/user/addresses/${id}/default`);
};
