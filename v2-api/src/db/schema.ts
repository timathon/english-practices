import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  username: text("username").unique(),
  displayUsername: text("displayUsername"),
  role: text("role").default("user"),
  textbooks: text("textbooks", { mode: "json" }).$type<string[]>(),
  subscriptionExpiry: integer("subscriptionExpiry", { mode: "timestamp" }),
  emailVerified: integer("emailVerified", { mode: "boolean" }).notNull(),
  image: text("image"),
  petState: text("petState", { mode: "json" }).$type<any>(),
  mistakeState: text("mistakeState", { mode: "json" }).$type<any>(),
  difficultyWeights: text("difficultyWeights", { mode: "json" }).$type<Record<string, Record<string, number>>>(),
  testdriveWindowStart: integer("testdriveWindowStart", { mode: "timestamp" }),
  testdriveCount: integer("testdriveCount").default(30),
  testdriveDailyLimit: integer("testdriveDailyLimit").default(5),
  testdriveLastDate: text("testdriveLastDate"),
  createdAt: integer("createdAt", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updatedAt", { mode: "timestamp" }).notNull()
});

export const session = sqliteTable("session", {
  id: text("id").primaryKey(),
  expiresAt: integer("expiresAt", { mode: "timestamp" }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: integer("createdAt", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updatedAt", { mode: "timestamp" }).notNull(),
  ipAddress: text("ipAddress"),
  userAgent: text("userAgent"),
  userId: text("userId").notNull().references(() => user.id)
});

export const account = sqliteTable("account", {
  id: text("id").primaryKey(),
  accountId: text("accountId").notNull(),
  providerId: text("providerId").notNull(),
  userId: text("userId").notNull().references(() => user.id),
  accessToken: text("accessToken"),
  refreshToken: text("refreshToken"),
  idToken: text("idToken"),
  accessTokenExpiresAt: integer("accessTokenExpiresAt", { mode: "timestamp" }),
  refreshTokenExpiresAt: integer("refreshTokenExpiresAt", { mode: "timestamp" }),
  scope: text("scope"),
  password: text("password"),
  createdAt: integer("createdAt", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updatedAt", { mode: "timestamp" }).notNull()
});

export const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: integer("expiresAt", { mode: "timestamp" }).notNull(),
  createdAt: integer("createdAt", { mode: "timestamp" }),
  updatedAt: integer("updatedAt", { mode: "timestamp" })
});

export const practiceRecords = sqliteTable("practice_records", {
    id: text("id").primaryKey(),
    userId: text("userId").notNull().references(() => user.id),
    unit: text("unit").notNull(),
    score: integer("score").notNull(),
    unfinished: integer("unfinished", { mode: "boolean" }).default(false).notNull(),
    answers: text("answers", { mode: "json" }),
    createdAt: integer("createdAt", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updatedAt", { mode: "timestamp" }).notNull()
});

export const practice = sqliteTable("practice", {
    id: text("id").primaryKey(),
    textbook: text("textbook").notNull(),
    unit: text("unit").notNull(),
    type: text("type").notNull(),
    title: text("title").notNull(),
    content: text("content", { mode: "json" }).notNull(),
    createdAt: integer("createdAt", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updatedAt", { mode: "timestamp" }).notNull()
});

export const vocabHooks = sqliteTable("vocab_hooks", {
    id: text("id").primaryKey(),
    word: text("word").notNull(),
    content: text("content").notNull(),
    userId: text("userId").notNull().references(() => user.id),
    status: text("status").default("pending").notNull(), // 'pending' | 'approved' | 'rejected'
    createdAt: integer("createdAt", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updatedAt", { mode: "timestamp" }).notNull()
});

