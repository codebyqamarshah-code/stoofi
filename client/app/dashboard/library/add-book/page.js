'use client';

import Link from 'next/link';

import React, { useState, useEffect } from 'react';
import { ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { extractSelectFieldValue } from '@/lib/libraryBookHelper';
import api from '@/services/api';

export default function AddBookPage() {
  const [categories, setCategories] = useState([]);
  const [subjects, setSubjects] = useState([]);
  
  const [formData, setFormData] = useState({
    title: '',
    categoryId: '',
    subject: '',
    bookNo: '',
    isbnNo: '',
    publisher: '',
    author: '',
    rackNo: '',
    quantity: '',
    price: '',
    description: ''
  });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const fetchDropdowns = async () => {
      try {
        const [cRes, sRes, libSubRes] = await Promise.all([
          api.get('/book-category').catch(() => null),
          api.get('/subject').catch(() => null),
          api.get('/library-subject').catch(() => null)
        ]);
        if (cRes?.success && Array.isArray(cRes.data)) setCategories(cRes.data);

        const merged = [];
        const seen = new Set();
        const addItem = (item) => {
          const name = String(item?.name || '').trim();
          if (!name) return;
          const key = name.toLowerCase();
          if (!seen.has(key)) {
            seen.add(key);
            merged.push({ _id: item._id || name, name });
          }
        };
        if (sRes?.success && Array.isArray(sRes.data)) sRes.data.forEach(addItem);
        if (libSubRes?.success && Array.isArray(libSubRes.data)) libSubRes.data.forEach(addItem);
        setSubjects(merged);
      } catch (err) {
        console.error(err);
      }
    };
    fetchDropdowns();
  }, []);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSelectChange = (name, value) => {
    const cleanValue = extractSelectFieldValue(value);
    setFormData(prev => ({ ...prev, [name]: cleanValue }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanTitle = String(formData.title || '').trim();
    const cleanCategoryId = extractSelectFieldValue(formData.categoryId);
    const cleanSubject = extractSelectFieldValue(formData.subject);

    if (!cleanTitle || !cleanCategoryId || !cleanSubject) {
      return alert('Please fill Title, Category, and Subject');
    }

    const matchedCategory = categories.find(c => String(c._id) === cleanCategoryId);

    try {
      setSubmitting(true);
      const res = await api.post('/book', {
        ...formData,
        title: cleanTitle,
        categoryId: cleanCategoryId,
        category: matchedCategory?.name || '',
        subject: cleanSubject
      });
      if (res?.success) {
        alert('Book saved successfully!');
        setFormData({
          title: '', categoryId: '', subject: '', bookNo: '', isbnNo: '',
          publisher: '', author: '', rackNo: '', quantity: '', price: '', description: ''
        });
      } else {
        alert(res?.message || 'Failed to save book');
      }
    } catch (err) {
      alert(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <h1 className="text-2xl font-bold text-zinc-950">Add Book</h1>
        <div className="flex items-center text-sm text-zinc-400">
          <Link href="/dashboard" className="hover:text-zinc-500 transition-colors">Dashboard</Link>
          <ChevronRight className="h-4 w-4 mx-1" />
          <span>Library</span>
          <ChevronRight className="h-4 w-4 mx-1" />
          <span className="text-zinc-950 font-bold">Add Book</span>
        </div>
      </div>

      <div className="bg-white border border-zinc-200 shadow-xs rounded-xl overflow-hidden">
        <div className="p-4 border-b border-zinc-200">
          <h2 className="text-lg font-semibold text-zinc-950">Add Book</h2>
        </div>
        
        <form onSubmit={handleSubmit} className="p-4 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
            <div className="space-y-1.5 xl:col-span-1">
              <Label className="text-xs font-semibold text-zinc-700 uppercase font-bold">Book Title <span className="text-rose-500">*</span></Label>
              <Input name="title" value={formData.title} onChange={handleChange} className="bg-white border-zinc-300 text-zinc-950 focus-visible:ring-zinc-600 text-zinc-950" />
            </div>
            
            <div className="space-y-1.5 xl:col-span-1">
              <Label className="text-xs font-semibold text-zinc-700 uppercase font-bold">Book Categories <span className="text-rose-500">*</span></Label>
              <SearchableSelect 
                name="categoryId" value={formData.categoryId} onChange={(v) => handleSelectChange('categoryId', v)}
                placeholder="Select Book Category *"
                options={categories.map(c => ({ label: c.name, value: c._id }))}
              />
            </div>

            <div className="space-y-1.5 xl:col-span-1">
              <Label className="text-xs font-semibold text-zinc-700 uppercase font-bold">Subject <span className="text-rose-500">*</span></Label>
              <SearchableSelect 
                name="subject" value={formData.subject} onChange={(v) => handleSelectChange('subject', v)}
                placeholder="Select Subjects *"
                options={subjects.map(s => ({ label: s.name, value: s.name }))}
              />
            </div>

            <div className="space-y-1.5 xl:col-span-1">
              <Label className="text-xs font-semibold text-zinc-700 uppercase font-bold">Book No</Label>
              <Input name="bookNo" value={formData.bookNo} onChange={handleChange} className="bg-white border-zinc-300 text-zinc-950 focus-visible:ring-zinc-600 text-zinc-950" />
            </div>

            <div className="space-y-1.5 xl:col-span-1">
              <Label className="text-xs font-semibold text-zinc-700 uppercase font-bold">ISBN No</Label>
              <Input name="isbnNo" value={formData.isbnNo} onChange={handleChange} className="bg-white border-zinc-300 text-zinc-950 focus-visible:ring-zinc-600 text-zinc-950" />
            </div>

            <div className="space-y-1.5 xl:col-span-1">
              <Label className="text-xs font-semibold text-zinc-700 uppercase font-bold">Publisher Name</Label>
              <Input name="publisher" value={formData.publisher} onChange={handleChange} className="bg-white border-zinc-300 text-zinc-950 focus-visible:ring-zinc-600 text-zinc-950" />
            </div>

            <div className="space-y-1.5 xl:col-span-1">
              <Label className="text-xs font-semibold text-zinc-700 uppercase font-bold">Author Name</Label>
              <Input name="author" value={formData.author} onChange={handleChange} className="bg-white border-zinc-300 text-zinc-950 focus-visible:ring-zinc-600 text-zinc-950" />
            </div>

            <div className="space-y-1.5 xl:col-span-1">
              <Label className="text-xs font-semibold text-zinc-700 uppercase font-bold">Rack Number</Label>
              <Input name="rackNo" value={formData.rackNo} onChange={handleChange} className="bg-white border-zinc-300 text-zinc-950 focus-visible:ring-zinc-600 text-zinc-950" />
            </div>

            <div className="space-y-1.5 xl:col-span-1">
              <Label className="text-xs font-semibold text-zinc-700 uppercase font-bold">Quantity</Label>
              <Input type="number" name="quantity" value={formData.quantity} onChange={handleChange} className="bg-white border-zinc-300 text-zinc-950 focus-visible:ring-zinc-600 text-zinc-950" />
            </div>

            <div className="space-y-1.5 xl:col-span-1">
              <Label className="text-xs font-semibold text-zinc-700 uppercase font-bold">Book Price</Label>
              <Input type="number" name="price" value={formData.price} onChange={handleChange} className="bg-white border-zinc-300 text-zinc-950 focus-visible:ring-zinc-600 text-zinc-950" />
            </div>

            <div className="space-y-1.5 xl:col-span-4">
              <Label className="text-xs font-semibold text-zinc-700 uppercase font-bold">Description</Label>
              <textarea 
                name="description" 
                value={formData.description} onChange={handleChange}
                className="flex min-h-[120px] w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-zinc-950 text-sm text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-600" 
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-zinc-200">
            <Link href="/dashboard/library/book-list">
              <Button type="button" variant="outline" className="h-10 rounded-xl px-5 text-zinc-700">
                Cancel
              </Button>
            </Link>
            <Button 
              disabled={submitting} 
              type="submit" 
              style={{ backgroundColor: '#084A86' }}
              className="hover:opacity-95 text-white font-bold h-10 px-8 rounded-xl shadow-xs cursor-pointer min-w-[180px]"
            >
              {submitting ? 'SAVING...' : 'SAVE BOOK TO CATALOG'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
