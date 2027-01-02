import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import mongoose, { type Model } from 'mongoose';
import type {
  AuditLogDoc,
  GovernmentProofDoc,
  InvitationDoc,
  NotificationDoc,
  PermissionDoc,
  PlanDoc,
  RefreshTokenDoc,
  RoleDoc,
  SubscriptionDoc,
  TenantDoc,
  TenantSettingsDoc,
  UserDoc,
  EmployeeOperationsDoc,
} from '../../../../shared/types.ts';
import {
  AuditLogModel,
  InvitationModel,
  NotificationModel,
  PermissionModel,
  PlanModel,
  RefreshTokenModel,
  RoleModel,
  SubscriptionModel,
  TenantModel,
  TenantSettingsModel,
  GovernmentProofModel,
  EmployeeOperationsModel,
  UserModel,
} from '../models/schemas.ts';

export type CollectionName =
  | 'tenants'
  | 'users'
  | 'roles'
  | 'permissions'
  | 'invitations'
  | 'plans'
  | 'subscriptions'
  | 'auditLogs'
  | 'notifications'
  | 'refreshTokens'
  | 'tenantSettings'
  | 'governmentProofs'
  | 'employeeOperations';

export interface CollectionMap {
  tenants: TenantDoc;
  users: UserDoc;
  roles: RoleDoc;
  permissions: PermissionDoc;
  invitations: InvitationDoc;
  plans: PlanDoc;
  subscriptions: SubscriptionDoc;
  auditLogs: AuditLogDoc;
  notifications: NotificationDoc;
  refreshTokens: RefreshTokenDoc;
  tenantSettings: TenantSettingsDoc;
  governmentProofs: GovernmentProofDoc;
  employeeOperations: EmployeeOperationsDoc;
}

type StoreData = {
  [K in CollectionName]: CollectionMap[K][];
};

const EMPTY_DATA: StoreData = {
  tenants: [],
  users: [],
  roles: [],
  permissions: [],
  invitations: [],
  plans: [],
  subscriptions: [],
  auditLogs: [],
  notifications: [],
  refreshTokens: [],
  tenantSettings: [],
  governmentProofs: [],
  employeeOperations: [],
};

const MONGOOSE_MODELS: Record<CollectionName, Model<any>> = {
  tenants: TenantModel,
  users: UserModel,
  roles: RoleModel,
  permissions: PermissionModel,
  invitations: InvitationModel,
  plans: PlanModel,
  subscriptions: SubscriptionModel,
  auditLogs: AuditLogModel,
  notifications: NotificationModel,
  refreshTokens: RefreshTokenModel,
  tenantSettings: TenantSettingsModel,
  governmentProofs: GovernmentProofModel,
  employeeOperations: EmployeeOperationsModel,
};

function generateObjectId(): string {
  return crypto.randomBytes(12).toString('hex');
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

function normalizeMongoDoc<T>(doc: any): T {
  if (!doc) return doc;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  if (plain._id) {
    plain._id = String(plain._id);
  }
  delete plain.__v;
  return plain as T;
}

function matchesFilter<T extends Record<string, any>>(doc: T, filter: Partial<T>): boolean {
  for (const [key, expected] of Object.entries(filter)) {
    if (expected === undefined) continue;
    if (doc[key] !== expected) return false;
  }
  return true;
}

class TenantOSDatabase {
  private mode: 'mongodb' | 'local_file' = 'local_file';
  private filePath: string;
  private cache: StoreData = deepClone(EMPTY_DATA);
  private initialized = false;

  constructor() {
    this.filePath = process.env.TENANTOS_DB_PATH
      ? path.resolve(process.env.TENANTOS_DB_PATH)
      : path.resolve(import.meta.dirname, '../../../data', 'tenantos-db.json');
  }

  public getMode(): 'mongodb' | 'local_file' {
    return this.mode;
  }

  public getHealth(): { status: 'ok' | 'unavailable'; mode: 'mongodb' | 'local_file' } {
    const connected = this.initialized && (this.mode !== 'mongodb' || mongoose.connection.readyState === 1);
    return { status: connected ? 'ok' : 'unavailable', mode: this.mode };
  }

  public async connect(): Promise<void> {
    if (this.initialized) return;

    const mongoUri = process.env.MONGODB_URI?.trim();
    if (mongoUri) {
      try {
        await mongoose.connect(mongoUri, {
          serverSelectionTimeoutMS: 6000,
        });
        this.mode = 'mongodb';
        this.initialized = true;
        console.log('[TenantOS DB] Connected to MongoDB Atlas via Mongoose ODM');
        return;
      } catch (err) {
        console.warn(
          '[TenantOS DB] MongoDB connection failed; falling back to persistent local document store:',
          err instanceof Error ? err.message : String(err)
        );
      }
    }

    // Persistent file-backed store fallback
    this.mode = 'local_file';
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (fs.existsSync(this.filePath)) {
      try {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<StoreData>;
        this.cache = {
          ...deepClone(EMPTY_DATA),
          ...parsed,
        };
      } catch {
        this.cache = deepClone(EMPTY_DATA);
        this.persistSync();
      }
    } else {
      this.cache = deepClone(EMPTY_DATA);
      this.persistSync();
    }
    this.initialized = true;
    console.log(`[TenantOS DB] Ready (persistent local store at ${path.relative(process.cwd(), this.filePath)})`);
  }

  private persistSync(): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${this.filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.cache, null, 2), 'utf-8');
    fs.renameSync(tmpPath, this.filePath);
  }

  public async find<K extends CollectionName>(
    collection: K,
    filter: Partial<CollectionMap[K]> = {},
    options?: {
      sort?: { field: keyof CollectionMap[K]; order: 'asc' | 'desc' };
      skip?: number;
      limit?: number;
    }
  ): Promise<CollectionMap[K][]> {
    if (this.mode === 'mongodb') {
      let query = MONGOOSE_MODELS[collection].find(filter as any).lean();
      if (options?.sort) {
        query = query.sort({ [options.sort.field as string]: options.sort.order === 'asc' ? 1 : -1 });
      }
      if (options?.skip) query = query.skip(options.skip);
      if (options?.limit) query = query.limit(options.limit);
      const docs = await query.exec();
      return docs.map((d) => normalizeMongoDoc<CollectionMap[K]>(d));
    }

    let items = this.cache[collection].filter((doc) => matchesFilter(doc as any, filter as any));
    if (options?.sort) {
      const { field, order } = options.sort;
      items = [...items].sort((a: any, b: any) => {
        const av = a[field] ?? '';
        const bv = b[field] ?? '';
        if (av < bv) return order === 'asc' ? -1 : 1;
        if (av > bv) return order === 'asc' ? 1 : -1;
        return 0;
      });
    }
    if (options?.skip) items = items.slice(options.skip);
    if (options?.limit) items = items.slice(0, options.limit);
    return deepClone(items);
  }

  public async findOne<K extends CollectionName>(
    collection: K,
    filter: Partial<CollectionMap[K]>
  ): Promise<CollectionMap[K] | null> {
    if (this.mode === 'mongodb') {
      const doc = await MONGOOSE_MODELS[collection].findOne(filter as any).lean().exec();
      return doc ? normalizeMongoDoc<CollectionMap[K]>(doc) : null;
    }
    const found = this.cache[collection].find((doc) => matchesFilter(doc as any, filter as any));
    return found ? deepClone(found) : null;
  }

  public async findById<K extends CollectionName>(
    collection: K,
    id: string
  ): Promise<CollectionMap[K] | null> {
    if (!id || typeof id !== 'string') return null;
    if (this.mode === 'mongodb') {
      if (!mongoose.isValidObjectId(id)) return null;
      const doc = await MONGOOSE_MODELS[collection].findById(id).lean().exec();
      return doc ? normalizeMongoDoc<CollectionMap[K]>(doc) : null;
    }
    const found = this.cache[collection].find((doc) => doc._id === id);
    return found ? deepClone(found) : null;
  }

  public async insertOne<K extends CollectionName>(
    collection: K,
    doc: Omit<CollectionMap[K], '_id'> & { _id?: string }
  ): Promise<CollectionMap[K]> {
    if (this.mode === 'mongodb') {
      const created = await MONGOOSE_MODELS[collection].create(doc as any);
      return normalizeMongoDoc<CollectionMap[K]>(created);
    }

    const withId = {
      ...deepClone(doc),
      _id: doc._id || generateObjectId(),
    } as CollectionMap[K];
    (this.cache[collection] as CollectionMap[K][]).push(withId);
    this.persistSync();
    return deepClone(withId);
  }

  public async updateById<K extends CollectionName>(
    collection: K,
    id: string,
    patch: Partial<CollectionMap[K]>
  ): Promise<CollectionMap[K] | null> {
    if (!id || typeof id !== 'string') return null;
    if (this.mode === 'mongodb') {
      if (!mongoose.isValidObjectId(id)) return null;
      const updated = await MONGOOSE_MODELS[collection]
        .findByIdAndUpdate(id, { $set: patch }, { new: true })
        .lean()
        .exec();
      return updated ? normalizeMongoDoc<CollectionMap[K]>(updated) : null;
    }

    const list = this.cache[collection] as CollectionMap[K][];
    const idx = list.findIndex((item) => item._id === id);
    if (idx === -1) return null;
    const merged = { ...list[idx], ...deepClone(patch), _id: id } as CollectionMap[K];
    list[idx] = merged;
    this.persistSync();
    return deepClone(merged);
  }

  public async updateMany<K extends CollectionName>(
    collection: K,
    filter: Partial<CollectionMap[K]>,
    patch: Partial<CollectionMap[K]>
  ): Promise<number> {
    if (this.mode === 'mongodb') {
      const res = await MONGOOSE_MODELS[collection].updateMany(filter as any, { $set: patch }).exec();
      return res.modifiedCount ?? 0;
    }

    let modified = 0;
    const list = this.cache[collection] as CollectionMap[K][];
    for (let i = 0; i < list.length; i++) {
      if (matchesFilter(list[i] as any, filter as any)) {
        list[i] = { ...list[i], ...deepClone(patch), _id: list[i]._id } as CollectionMap[K];
        modified++;
      }
    }
    if (modified > 0) this.persistSync();
    return modified;
  }

  public async deleteById<K extends CollectionName>(collection: K, id: string): Promise<boolean> {
    if (!id || typeof id !== 'string') return false;
    if (this.mode === 'mongodb') {
      if (!mongoose.isValidObjectId(id)) return false;
      const res = await MONGOOSE_MODELS[collection].findByIdAndDelete(id).exec();
      return Boolean(res);
    }

    const list = this.cache[collection] as CollectionMap[K][];
    const idx = list.findIndex((item) => item._id === id);
    if (idx === -1) return false;
    list.splice(idx, 1);
    this.persistSync();
    return true;
  }

  public async count<K extends CollectionName>(
    collection: K,
    filter: Partial<CollectionMap[K]> = {}
  ): Promise<number> {
    if (this.mode === 'mongodb') {
      return MONGOOSE_MODELS[collection].countDocuments(filter as any).exec();
    }
    return this.cache[collection].filter((doc) => matchesFilter(doc as any, filter as any)).length;
  }
}

export const db = new TenantOSDatabase();
