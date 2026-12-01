import { z } from "zod";
import { adInputSchema } from "./ads";
import { outgoingMessageSchema } from "./chat";
import { reviewReplySchema } from "./reviews";

const id = z.string();
const date = z.iso.datetime();
const count = z.int().nonnegative();
const amount = z.int().nonnegative().meta({ format: "int64" });
const currency = z.enum(["KGS", "USD"]);
const condition = z.enum(["new", "used"]);
const sort = z.enum(["new", "cheap", "expensive"]);
const adStatus = z.enum(["draft", "pending", "active", "rejected", "sold", "closed"]);
const tierKey = z.enum(["bump", "top3", "top7", "vip"]);
const orderStatus = z.enum(["created", "pending", "paid", "failed", "refunded"]);
const text = z.string();
const flag = z.boolean();
const attrs = z.record(text, z.union([text, z.number(), flag]));

const Photo = z.object({ id, width: z.int().positive(), height: z.int().positive(), blur: text });
const PhotoRef = Photo.pick({ id: true, blur: true });
const Rating = z.object({ avg: z.number().nullable(), count });
const PublicUser = z.object({ id, name: text, city: text, createdAt: date, lastSeenAt: date });
const User = PublicUser.extend({ phone: text.nullable(), email: text.nullable(), role: z.enum(["user", "admin"]) });
const Ad = z.object({
  id, userId: id, category: text, title: text, description: text, price: amount.nullable(),
  currency, negotiable: flag, condition: condition.nullable(), city: text, district: text, attrs, status: adStatus,
  rejectReason: text.nullable(), views: count, phoneViews: count,
  createdAt: date, updatedAt: date, bumpedAt: date, promotedUntil: date.nullable(),
});
const Card = Ad.extend({ photo: Photo.nullable(), promoted: flag });
const Items = z.object({ items: z.array(Card) });
const ChatAd = Ad.pick({ id: true, title: true, price: true, currency: true });
const Message = z.object({
  id, conversationId: id, senderId: id, kind: z.enum(["text", "photo", "place"]),
  body: text, payload: z.record(text, z.unknown()).nullable(), createdAt: date, readAt: date.nullable(),
});
const CategoryAttr = z.object({
  key: text, label: text, kind: z.enum(["select", "number", "text", "bool"]),
  options: z.array(text).optional(), unit: text.optional(), min: z.number().optional(), max: z.number().optional(),
  filter: flag.optional(), required: flag.optional(), placeholder: text.optional(),
});
const Category = z.object({ slug: text, name: text, condition: flag, priceLabel: text, currency, attrs: z.array(CategoryAttr) });
const Tier = z.object({ name: text, note: text, price: amount, days: count });
const Ok = z.object({ ok: z.literal(true) });
const OrderStatus = z.object({ status: orderStatus });
const ErrorResponse = z.object({ error: text, fields: z.record(text, text).optional() });

export const responseSchemas = {
  Photo, PhotoRef, Rating, PublicUser, User, Ad, Card, Items, Message, CategoryAttr, Category, Tier, Ok,
  OrderStatus, ErrorResponse,
  Meta: z.object({
    categories: z.array(Category),
    cities: z.array(z.object({ slug: text, name: text, in: text })),
    tiers: z.record(tierKey, Tier),
    payments: z.enum(["freedom", "test"]),
  }),
  Suggestions: z.object({ categories: z.array(Category.pick({ slug: true, name: true })), titles: z.array(text) }),
  Session: z.object({ token: text, expiresAt: date, user: User }),
  Me: z.object({ user: User, unread: count, rating: Rating }),
  MyAds: Items.extend({
    moderation: z.array(z.object({ id, adId: id, title: text, decision: z.enum(["approved", "rejected"]), reason: text.nullable(), createdAt: date })),
  }),
  Profile: z.object({ user: User }),
  AdsPage: Items.extend({ nextCursor: text.nullable(), favorites: z.array(id) }),
  CreatedAd: z.object({ id, status: z.enum(["active", "pending"]) }),
  AdDetail: z.object({
    ad: Ad, photos: z.array(Photo), seller: PublicUser.extend({ hasPhone: flag, rating: Rating }), favorite: flag, mine: flag,
  }),
  Favorite: z.object({ on: flag }),
  Phone: z.object({ phone: text }),
  Conversation: z.object({ conversationId: id }),
  Promotion: z.discriminatedUnion("provider", [
    z.object({ orderId: id, provider: z.literal("stub"), amount }),
    z.object({ orderId: id, provider: z.literal("freedom"), amount, paymentUrl: z.url() }),
  ]),
  Order: OrderStatus.extend({ id, tier: tierKey, amount, adId: id }),
  Inbox: z.object({
    items: z.array(z.object({
      id, role: z.enum(["buyer", "seller"]), unread: count, other: PublicUser,
      ad: ChatAd.extend({ status: adStatus }), photo: PhotoRef.nullable(),
      last: Message.pick({ kind: true, body: true, senderId: true, createdAt: true }),
    })),
  }),
  Thread: z.object({
    id, other: PublicUser, blocked: flag, ad: ChatAd.extend({ city: text }).nullable(),
    photo: PhotoRef.nullable(), canReview: flag, messages: z.array(Message),
  }),
  SellerPage: Items.extend({
    user: PublicUser, rating: Rating, canReview: flag,
    reviews: z.array(z.object({
      id, rating: z.int().min(1).max(5), text, reply: text.nullable(), createdAt: date,
      author: PublicUser.pick({ id: true, name: true }),
    })),
  }),
};

export const requestSchemas = {
  AdInput: adInputSchema,
  RequestCode: z.object({ phone: text }),
  VerifyCode: z.object({ phone: text, code: text }),
  ProfileInput: z.object({ name: text.optional(), city: text.optional() }),
  AdStatusInput: z.object({ status: z.enum(["active", "sold", "closed"]) }),
  PromotionInput: z.object({ tier: tierKey }),
  TestPayment: z.object({ ok: flag }),
  MessageInput: outgoingMessageSchema,
  ReviewInput: z.object({ rating: z.int().min(1).max(5), text: text.optional() }),
  ReviewReplyInput: reviewReplySchema,
  ReportInput: z.object({
    targetType: z.enum(["ad", "user", "message"]), targetId: id, reason: text, note: text.optional(),
  }),
};

export type Operation = {
  id: string;
  response: keyof typeof responseSchemas;
  auth?: "required" | "optional" | "bearer";
  body?: keyof typeof requestSchemas;
  query?: Record<string, z.ZodType>;
  status?: 201;
  errors?: number[];
  description?: string;
};

const adsQuery = {
  q: text.max(100), city: text, cat: text,
  pmin: z.number().nonnegative(), pmax: z.number().nonnegative(), cur: currency,
  cond: condition, photo: z.literal("1"), sort, cursor: text, limit: z.int().min(1).max(60),
};

export const operations = {
  "GET meta": { id: "getMeta", response: "Meta" },
  "GET suggest": { id: "getSuggestions", response: "Suggestions", query: { q: text.max(60) } },
  "POST auth/code": { id: "requestCode", response: "Ok", body: "RequestCode", errors: [422, 429, 503] },
  "POST auth/verify": { id: "verifyCode", response: "Session", body: "VerifyCode", errors: [403, 422, 429, 503] },
  "POST auth/logout": { id: "logout", response: "Ok", auth: "bearer", description: "Ends the supplied Bearer token's session." },
  "GET me": { id: "getMe", response: "Me", auth: "required" },
  "PATCH me": { id: "updateProfile", response: "Profile", auth: "required", body: "ProfileInput", errors: [422] },
  "GET me/ads": { id: "listMyAds", response: "MyAds", auth: "required" },
  "GET ads": {
    id: "listAds", response: "AdsPage", auth: "optional", query: adsQuery,
    description: "For category attributes, add a_<key> for exact values or a_<key>min and a_<key>max for numeric bounds. Use the attributes from getMeta.",
  },
  "POST ads": { id: "createAd", response: "CreatedAd", auth: "required", body: "AdInput", status: 201, errors: [403, 422] },
  "GET ads/:id": { id: "getAd", response: "AdDetail", auth: "optional", errors: [404] },
  "PUT ads/:id": { id: "updateAd", response: "Ok", auth: "required", body: "AdInput", errors: [403, 404, 422] },
  "POST ads/:id/status": { id: "updateAdStatus", response: "Ok", auth: "required", body: "AdStatusInput", errors: [403, 404, 422], description: "Republishing runs automatic moderation again." },
  "POST ads/:id/favorite": { id: "toggleFavorite", response: "Favorite", auth: "required" },
  "POST ads/:id/phone": { id: "getAdPhone", response: "Phone", auth: "required", errors: [404], description: "Reveals and counts a phone lookup on an active listing." },
  "POST ads/:id/chat": { id: "startChat", response: "Conversation", auth: "required", errors: [422] },
  "POST ads/:id/promote": { id: "promoteAd", response: "Promotion", auth: "required", body: "PromotionInput", errors: [422] },
  "POST orders/:id/test-pay": { id: "testPayment", response: "OrderStatus", auth: "required", body: "TestPayment", errors: [404, 422] },
  "GET orders/:id": { id: "getOrder", response: "Order", auth: "required", errors: [404] },
  "GET favorites": { id: "listFavorites", response: "Items", auth: "required" },
  "GET chats": { id: "listChats", response: "Inbox", auth: "required" },
  "GET chats/:id": { id: "getChat", response: "Thread", auth: "required", errors: [404], description: "Marks messages from the other participant as read." },
  "POST chats/:id/messages": { id: "sendMessage", response: "Message", auth: "required", body: "MessageInput", status: 201, errors: [422] },
  "POST chats/:id/read": { id: "markChatRead", response: "Ok", auth: "required" },
  "GET users/:id": { id: "getSeller", response: "SellerPage", auth: "optional", errors: [404] },
  "POST users/:id/reviews": { id: "addReview", response: "Ok", auth: "required", body: "ReviewInput", status: 201, errors: [422] },
  "POST reviews/:id/reply": { id: "replyToReview", response: "Ok", auth: "required", body: "ReviewReplyInput", errors: [422] },
  "POST reports": { id: "createReport", response: "Ok", auth: "optional", body: "ReportInput", status: 201, errors: [422], description: "Message reports require a signed-in recipient. Profile reports require a signed-in reporter and another active user. Repeated message or profile submissions keep one open report per reporter and target." },
} satisfies Record<`${"GET" | "POST" | "PUT" | "PATCH"} ${string}`, Operation>;
