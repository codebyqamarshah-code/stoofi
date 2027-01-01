const { describe, it, before, after } = require('node:test');
const assert = require('node:assert');
const dns = require('dns');
const path = require('path');
const mongoose = require('../node_modules/mongoose');

try {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
} catch (_) {}

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb+srv://codebyqamarshah_db_user:Syed-123%40345@stoofi.btgzyb6.mongodb.net/stoofi?appName=stoofi';

describe('Library Module Models & MongoDB Atlas Verification', () => {
  let BookCategory, Book, IssueBook, LibraryMember, LibrarySubject;

  before(async () => {
    await mongoose.connect(MONGODB_URI, {
      serverSelectionTimeoutMS: 8000,
      socketTimeoutMS: 45000,
      maxPoolSize: 10
    });

    const models = require('../lib/models');
    BookCategory = models.BookCategory;
    Book = models.Book;
    IssueBook = models.IssueBook;
    LibraryMember = models.LibraryMember;
    LibrarySubject = models.LibrarySubject;
  });

  after(async () => {
    await mongoose.disconnect();
  });

  it('1. BookCategory model exists and queries safely (Read-Only)', async () => {
    assert.ok(BookCategory, 'BookCategory model should exist');
    assert.strictEqual(typeof BookCategory.find, 'function', 'BookCategory must have find method');
    assert.strictEqual(typeof BookCategory.create, 'function', 'BookCategory must have create method');

    // Strict Read-Only query — does NOT create, insert, or delete any records in live database
    const existing = await BookCategory.find().limit(5).lean();
    assert.ok(Array.isArray(existing), 'BookCategory query should return an array');
  });

  it('2. Book, IssueBook, LibraryMember, and LibrarySubject models exist and query', async () => {
    assert.ok(Book, 'Book model should exist');
    assert.ok(IssueBook, 'IssueBook model should exist');
    assert.ok(LibraryMember, 'LibraryMember model should exist');
    assert.ok(LibrarySubject, 'LibrarySubject model should exist');

    const [books, issues, members, subjects] = await Promise.all([
      Book.find().limit(5).lean(),
      IssueBook.find().limit(5).lean(),
      LibraryMember.find().limit(5).lean(),
      LibrarySubject.find().limit(5).lean()
    ]);

    assert.ok(Array.isArray(books), 'Books must be array');
    assert.ok(Array.isArray(issues), 'Issues must be array');
    assert.ok(Array.isArray(members), 'Members must be array');
    assert.ok(Array.isArray(subjects), 'Subjects must be array');
  });
});

describe('Library Book Payload & Select Normalization', () => {
  it('3. Book payload & SearchableSelect event normalization prevent CastError on Add Book', async () => {
    const helper = await import('file://' + path.resolve(__dirname, '../lib/libraryBookHelper.js').replace(/\\/g, '/'));

    assert.strictEqual(
      helper.extractSelectFieldValue({ target: { name: 'categoryId', value: '6b17c91261d3d2e1d923e663' }, value: '6b17c91261d3d2e1d923e663' }),
      '6b17c91261d3d2e1d923e663'
    );
    assert.strictEqual(helper.extractSelectFieldValue('  General Science  '), 'General Science');

    const normalized = helper.normalizeBookPayload({
      title: '  science ',
      categoryId: { target: { name: 'categoryId', value: '6b17c91261d3d2e1d923e663' }, value: '6b17c91261d3d2e1d923e663' },
      subject: { target: { name: 'subject', value: 'General Science' }, value: 'General Science' },
      bookNo: '101',
      isbnNo: '00000099991111',
      quantity: '606',
      price: '500'
    });

    assert.strictEqual(normalized.title, 'science');
    assert.strictEqual(normalized.categoryId, '6b17c91261d3d2e1d923e663');
    assert.strictEqual(normalized.subject, 'General Science');
    assert.strictEqual(normalized.quantity, 606);
    assert.strictEqual(normalized.price, 500);
    assert.strictEqual(typeof normalized.categoryId, 'string');
    assert.strictEqual(typeof normalized.subject, 'string');

    // Explicit 0 copies must be preserved (out of stock), blank defaults to 1
    assert.strictEqual(helper.normalizeBookPayload({ title: 'Zero Stock', quantity: 0 }).quantity, 0);
    assert.strictEqual(helper.normalizeBookPayload({ title: 'Default Stock', quantity: '' }).quantity, 1);

    // Partial PUT update must not inject empty defaults for omitted fields
    const partialPut = helper.normalizeBookPayload({ quantity: 5 }, { partial: true });
    assert.deepStrictEqual(partialPut, { quantity: 5 });
  });
});
