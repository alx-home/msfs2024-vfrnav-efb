/* eslint-disable @typescript-eslint/no-explicit-any */
/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright © 2024 Alexandre GARCIN
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the
 * GNU General Public License as published by the Free Software Foundation, version 3.
 *
 * This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without
 * even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU
 * General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License along with this program. If
 * not, see <https://www.gnu.org/licenses/>.
 */

type PartialObjectMapper<T> = {
  [K in keyof T as T[K] extends Required<T>[K] ? K : never]: PartialTypeRecord<T[K]>;
};

export type PartialTypeRecord<T> =
  T extends (unknown[]) ? { array: true, record: PartialTypeRecord<T[number]> }
  : T extends typeof Function ? never
  : T extends object ? PartialObjectMapper<T>
  : T extends boolean ? 'boolean'
  : T extends number ? 'number'
  : T extends bigint ? 'bigint'
  : T extends string ? 'string'
  : T;

type ExtendIf<T, U = T> = T extends never ? never : object extends T ? never : U;

/**
 * @brief Keys a type declares as optional, i.e. whose value accepts `undefined`.
 *
 * Checking `undefined extends T[K]` is a lot cheaper than comparing against `Required<T>[K]`:
 * it never has to build the required version of the whole type, which is what made the
 * compiler give up on the deepest records with "Type instantiation is excessively deep".
 */
type OptionalKeys<T> = { [K in keyof T]-?: undefined extends T[K] ? K : never }[keyof T];

/** @brief Keys a type declares as always present. */
type RequiredKeys<T> = { [K in keyof T]-?: undefined extends T[K] ? never : K }[keyof T];

type ExtendObjectMapper<T> = {
  [K in OptionalKeys<T>]-?: { optional: true, record: TypeRecord2<T[K]> };
} & {
  [K in RequiredKeys<T> as (ExtendTypeRecord<T[K]> extends infer R ? ExtendIf<R, K> : never)]: ExtendTypeRecord<T[K]>;
};


export type ExtendTypeRecord<T> =
  T extends (unknown[]) ? ExtendIf<ExtendTypeRecord<T[number]>, { array: true, record: TypeRecord2<T[number]> }>
  : T extends object ? ExtendIf<ExtendObjectMapper<T>>
  : never;

type ObjectMapper<T> = {
  [K in RequiredKeys<T>]: TypeRecord2<T[K]>;
} & {
  [K in OptionalKeys<T>]-?: { optional: true, record: TypeRecord2<T[K]> };
};

export type TypeRecord2<T> =
  T extends (unknown[]) ? { array: true, record: TypeRecord2<T[number]> }
  : T extends typeof Function ? never
  : T extends object ? ObjectMapper<T>
  : T extends boolean ? 'boolean'
  : T extends number ? 'number'
  : T extends bigint ? 'bigint'
  : T extends string ? 'string'
  : T;

export type TypeRecord<T> = TypeRecord2<T> & {
  defaultValues: T
};

const SCALAR_TYPE_NAMES = new Set(['boolean', 'number', 'bigint', 'string']);

const isScalarType = (type: unknown): boolean => SCALAR_TYPE_NAMES.has(typeof type);

const isTwoKeyRecord = (type: unknown): type is Record<string, unknown> =>
  (type !== null) && (typeof type === 'object') && (Object.keys(type).length === 2);

const isArrayTypeRecord = (type: unknown): type is { array: true, record: unknown } =>
  isTwoKeyRecord(type) && ('array' in type) && ('record' in type);

const isOptionalTypeRecord = (type: unknown): type is { optional: true, record: unknown } =>
  isTwoKeyRecord(type) && ('optional' in type) && ('record' in type);

const isMatchingObject = <T,>(elem: unknown, type: object): elem is T => {
  if ((typeof elem !== 'object') || (elem === null)) {
    return false;
  }

  for (const [key, value] of Object.entries(type)) {
    if (key !== 'defaultValues'
      && !isType((elem as Record<string, unknown>)[key], value as TypeRecord<unknown>)) {
      return false;
    }
  }

  return true;
};

export const isType = <T,>(elem: unknown, type: TypeRecord<T>): elem is T => {
  if (isScalarType(type)) {
    return typeof elem === type;
  }

  console.assert(typeof type === 'object');

  if (isArrayTypeRecord(type)) {
    if (!Array.isArray(elem)) {
      return false;
    }

    return elem.every(current => isType(current, type.record as TypeRecord<unknown>));
  }

  if (isOptionalTypeRecord(type)) {
    return (elem === undefined) || isType(elem, type.record as TypeRecord<unknown>);
  }

  return isMatchingObject<T>(elem, type as object);
}

const reduceKnownObject = <T,>(elem: T, type: object): T => {
  console.assert(typeof elem === 'object');

  const result: object = {};
  for (const [key, value] of Object.entries(type)) {
    if (key !== 'defaultValues') {
      const subElem = elem[key as keyof T];
      const res = reduceImpl(subElem, value);
      if (res !== undefined) {
        (result[key as keyof object] as unknown) = res;
      }
    }
  }

  return result as T;
};

const reduceImpl = <T,>(elem: T, type: unknown): T => {
  console.assert(type !== undefined);

  if (isScalarType(type)) {
    return elem;
  }

  if (isArrayTypeRecord(type)) {
    console.assert(Array.isArray(elem));
    return (elem as []).map(value => reduceImpl(value, type.record)).filter(value => value !== undefined) as T;
  }

  console.assert(typeof type === 'object');

  if (isOptionalTypeRecord(type)) {
    return elem === undefined ? undefined as T : reduceImpl(elem, type.record);
  }

  return reduceKnownObject(elem, type as object);
}

export const reduce = <T,>(elem: T, type: TypeRecord<T>): T => reduceImpl(elem, type)

const fillImpl = <T,>(elem: T, defaultValue: T): T => {
  if (defaultValue === undefined) {
    return elem;
  }

  {
    const type = ['boolean', 'number', 'bigint', 'string'].find(e => e === typeof defaultValue)
    if (type) {
      if (elem !== undefined && typeof elem === type) {
        return elem
      }
      return defaultValue;
    }
  }

  if (Array.isArray(defaultValue)) {
    if (!Array.isArray(elem)) {
      return defaultValue;
    }
    return (elem as []).map(value => fillImpl(value, (defaultValue as Array<unknown>)[0])) as T;
  }

  console.assert(typeof defaultValue === 'object')
  if (typeof elem !== 'object') {
    return defaultValue;
  }

  for (const [key, value] of Object.entries(defaultValue as object)) {
    const subElem = (elem as T)[key as keyof T];

    (elem as T)[key as keyof T] = fillImpl(subElem, value);
  }

  return elem;
}

export const fill = <T,>(elem: T, defaultValue: T): T => fillImpl(elem, defaultValue)

export const deepEquals = (object1: object, object2: object) => {
  const keys1 = Object.keys(object1);
  const keys2 = Object.keys(object2);
  if (keys1.length !== keys2.length) {
    return false;
  }
  for (const key of keys1) {
    const val1 = object1[key as keyof object];
    const val2 = object2[key as keyof object];
    const areObjects = isObject(val1) && isObject(val2);
    if (
      areObjects && !deepEquals(val1, val2) ||
      !areObjects && val1 !== val2
    ) {
      return false;
    }
  }
  return true;
}

export const isObject = (object: object) => object != null && typeof object === 'object'

const GenRecord2 = <T,>(defaultValue: T): PartialTypeRecord<T> => {
  if (['boolean', 'number', 'bigint', 'string'].includes(typeof defaultValue)) {
    return typeof defaultValue as PartialTypeRecord<T>;
  }

  if (Array.isArray(defaultValue)) {
    return undefined as PartialTypeRecord<T>;
  }

  console.assert(typeof defaultValue === 'object')

  const result = {};
  for (const [key, value] of Object.entries(defaultValue as object)) {
    (result as any)[key] = GenRecord2(value);
  }

  return result as PartialTypeRecord<T>;
}

const mergeExtensions = (result: any, extensions: Record<string, unknown>, record: any): any => {
  for (const [key, value] of Object.entries(extensions)) {
    if (key !== "defaultValues") {
      if (!result[key]) {
        result[key] = value;
      } else {
        result[key] = AppendExt(value, record[key]);
      }
    }
  }

  return result;
};

const AppendExt = (extensions: any, record?: any): any => {
  if (isScalarType(extensions)) {
    return extensions;
  }

  if (isArrayTypeRecord(extensions)) {
    if (!record) {
      return extensions;
    }

    console.assert(Object.keys(record).length === 2 && record['array'] && record['record']);
    return { array: true, record: AppendExt(extensions.record, record.record) };
  }

  console.assert(typeof extensions === 'object');

  if (!record) {
    return extensions;
  }

  const result = isOptionalTypeRecord(extensions)
    ? { optional: true, record }
    : record;

  return mergeExtensions(result, extensions as Record<string, unknown>, record);
}

/**
 * @brief Build the type record of a value, its optional leaves included.
 *
 * `extensions` only describes the leaves a default value cannot reveal, such as an optional
 * field left out of the defaults. Its type is inferred from the argument instead of being
 * derived from `T`: computing the whole record of a large settings type up front is what made
 * the compiler report "Type instantiation is excessively deep and possibly infinite".
 *
 * @param defaultValues Default value of every leaf.
 * @param extensions Records of the leaves the defaults do not cover.
 *
 * @returns The type record, carrying the defaults.
 */
export const GenRecord = <T, R extends object | undefined = object>(
  defaultValues: T, extensions: R
): TypeRecord<T> => {
  const record = AppendExt(extensions as any, GenRecord2(defaultValues) as any);
  return { ...record, defaultValues };
}

