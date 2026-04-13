import React, { useState, useEffect } from 'react';
import { collection, onSnapshot, doc, updateDoc, addDoc, deleteDoc, query, orderBy, limit, getDocs } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useAuth } from '../contexts/AuthContext';
import { Plus, Edit2, Trash2, AlertCircle, Sparkles } from 'lucide-react';
import { generateInventoryAlerts } from '../services/aiService';
import Markdown from 'react-markdown';

interface MenuItem {
  id: string;
  name: string;
  category: string;
  price: number;
  stockQuantity: number;
  isAvailable: boolean;
  imageUrl?: string;
}

export function Inventory() {
  const { user } = useAuth();
  const [items, setItems] = useState<MenuItem[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [aiAlerts, setAiAlerts] = useState<string | null>(null);
  const [isGeneratingAlerts, setIsGeneratingAlerts] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    category: '',
    price: '',
    stockQuantity: '',
    isAvailable: true,
    imageUrl: ''
  });

  useEffect(() => {
    const unsubscribe = onSnapshot(collection(db, 'menu_items'), (snapshot) => {
      const menuItems: MenuItem[] = [];
      snapshot.forEach((doc) => {
        menuItems.push({ id: doc.id, ...doc.data() } as MenuItem);
      });
      setItems(menuItems);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'menu_items');
    });

    return () => unsubscribe();
  }, []);

  const handleGenerateAlerts = async () => {
    if (items.length === 0) return;
    setIsGeneratingAlerts(true);
    try {
      // Fetch recent orders for velocity calculation
      const q = query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(150));
      const snapshot = await getDocs(q);
      const recentOrders = snapshot.docs.map(doc => doc.data());
      
      const alerts = await generateInventoryAlerts(items, recentOrders);
      setAiAlerts(alerts);
    } catch (error) {
      console.error(error);
      setAiAlerts("Failed to generate inventory alerts. Please try again later.");
    } finally {
      setIsGeneratingAlerts(false);
    }
  };

  const handleSeedData = async () => {
    if (!window.confirm('This will add sample items to your inventory. Continue?')) return;
    
    const sampleItems = [
      { name: 'Chicken Biryani', category: 'Meals', price: 150, stockQuantity: 50, isAvailable: true, imageUrl: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=500&q=80' },
      { name: 'Veg Thali', category: 'Meals', price: 120, stockQuantity: 40, isAvailable: true, imageUrl: 'https://images.unsplash.com/photo-1546833999-b9f581a1996d?w=500&q=80' },
      { name: 'Paneer Butter Masala', category: 'Meals', price: 140, stockQuantity: 30, isAvailable: true, imageUrl: 'https://images.unsplash.com/photo-1631452180519-c014fe946bc0?w=500&q=80' },
      { name: 'Samosa', category: 'Snacks', price: 20, stockQuantity: 100, isAvailable: true, imageUrl: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?w=500&q=80' },
      { name: 'French Fries', category: 'Snacks', price: 60, stockQuantity: 80, isAvailable: true, imageUrl: 'https://images.unsplash.com/photo-1576107232684-1279f390859f?w=500&q=80' },
      { name: 'Masala Dosa', category: 'Meals', price: 80, stockQuantity: 60, isAvailable: true, imageUrl: 'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?w=500&q=80' },
      { name: 'Cold Coffee', category: 'Drinks', price: 70, stockQuantity: 40, isAvailable: true, imageUrl: 'https://images.unsplash.com/photo-1461023058943-07cb84a08e4a?w=500&q=80' },
      { name: 'Fresh Lime Soda', category: 'Drinks', price: 40, stockQuantity: 50, isAvailable: true, imageUrl: 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=500&q=80' },
      { name: 'Masala Chai', category: 'Drinks', price: 15, stockQuantity: 200, isAvailable: true, imageUrl: 'https://images.unsplash.com/photo-1561336313-0bd5e0b27ec8?w=500&q=80' },
    ];

    try {
      for (const item of sampleItems) {
        await addDoc(collection(db, 'menu_items'), {
          ...item,
          createdAt: new Date().toISOString()
        });
      }
      alert('Sample data added successfully!');
    } catch (error) {
      console.error(error);
      alert('Failed to add sample data.');
    }
  };

  const handleOpenModal = (item?: MenuItem) => {
    if (item) {
      setEditingItem(item);
      setFormData({
        name: item.name,
        category: item.category,
        price: item.price.toString(),
        stockQuantity: item.stockQuantity.toString(),
        isAvailable: item.isAvailable,
        imageUrl: item.imageUrl || ''
      });
    } else {
      setEditingItem(null);
      setFormData({
        name: '',
        category: '',
        price: '',
        stockQuantity: '',
        isAvailable: true,
        imageUrl: ''
      });
    }
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    const itemData = {
      name: formData.name,
      category: formData.category,
      price: parseFloat(formData.price),
      stockQuantity: parseInt(formData.stockQuantity, 10),
      isAvailable: formData.isAvailable,
      imageUrl: formData.imageUrl,
      createdAt: new Date().toISOString()
    };

    try {
      if (editingItem) {
        await updateDoc(doc(db, 'menu_items', editingItem.id), {
          ...itemData,
          createdAt: undefined // Don't overwrite createdAt
        });
      } else {
        await addDoc(collection(db, 'menu_items'), itemData);
      }
      setIsModalOpen(false);
    } catch (error) {
      handleFirestoreError(error, editingItem ? OperationType.UPDATE : OperationType.CREATE, 'menu_items');
    }
  };

  const handleDelete = async (id: string) => {
    if (window.confirm('Are you sure you want to delete this item?')) {
      try {
        await deleteDoc(doc(db, 'menu_items', id));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `menu_items/${id}`);
      }
    }
  };

  const lowStockItems = items.filter(item => item.stockQuantity <= 10);

  return (
    <div className="max-w-6xl mx-auto">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Inventory Management</h1>
        <div className="flex gap-3">
          <button
            onClick={handleGenerateAlerts}
            disabled={isGeneratingAlerts || items.length === 0}
            className="flex items-center px-4 py-2 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white rounded-lg transition-all disabled:opacity-50 font-medium shadow-sm"
          >
            {isGeneratingAlerts ? (
              <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin mr-2"></div>
            ) : (
              <Sparkles className="w-5 h-5 mr-2" />
            )}
            {isGeneratingAlerts ? 'Analyzing...' : 'AI Restock Analysis'}
          </button>
          {user?.role === 'admin' && (
            <>
              <button
                onClick={handleSeedData}
                className="flex items-center px-4 py-2 bg-white border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors shadow-sm"
              >
                Seed Sample Data
              </button>
              <button
                onClick={() => handleOpenModal()}
                className="flex items-center px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors shadow-sm"
              >
                <Plus className="w-5 h-5 mr-2" />
                Add Item
              </button>
            </>
          )}
        </div>
      </div>

      {aiAlerts && (
        <div className="bg-gradient-to-br from-indigo-50 to-purple-50 rounded-2xl p-6 shadow-sm border border-indigo-100 mb-6">
          <div className="flex items-center mb-4">
            <Sparkles className="w-6 h-6 text-indigo-600 mr-2" />
            <h3 className="text-lg font-bold text-indigo-900">AI Inventory & Restock Analysis</h3>
          </div>
          <div className="prose prose-indigo max-w-none text-gray-700 text-sm">
            <Markdown>{aiAlerts}</Markdown>
          </div>
        </div>
      )}

      {lowStockItems.length > 0 && (
        <div className="mb-6 bg-yellow-50 border border-yellow-200 rounded-xl p-4 flex items-start">
          <AlertCircle className="w-5 h-5 text-yellow-600 mt-0.5 mr-3 flex-shrink-0" />
          <div>
            <h3 className="text-sm font-medium text-yellow-800">Low Stock Alerts</h3>
            <div className="mt-1 text-sm text-yellow-700">
              {lowStockItems.map(item => (
                <span key={item.id} className="mr-4">• {item.name} ({item.stockQuantity} left)</span>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-gray-500">
            <thead className="text-xs text-gray-700 uppercase bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-6 py-4">Item</th>
                <th className="px-6 py-4">Category</th>
                <th className="px-6 py-4">Price</th>
                <th className="px-6 py-4">Stock</th>
                <th className="px-6 py-4">Status</th>
                {user?.role === 'admin' && <th className="px-6 py-4 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="bg-white border-b border-gray-100 hover:bg-gray-50">
                  <td className="px-6 py-4 font-medium text-gray-900 flex items-center">
                    {item.imageUrl && (
                      <img src={item.imageUrl} alt="" className="w-8 h-8 rounded object-cover mr-3" />
                    )}
                    {item.name}
                  </td>
                  <td className="px-6 py-4">{item.category}</td>
                  <td className="px-6 py-4 font-medium text-gray-900">₹{item.price.toFixed(2)}</td>
                  <td className="px-6 py-4">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${
                      item.stockQuantity > 10 ? 'bg-green-100 text-green-800' :
                      item.stockQuantity > 0 ? 'bg-yellow-100 text-yellow-800' :
                      'bg-red-100 text-red-800'
                    }`}>
                      {item.stockQuantity}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${
                      item.isAvailable ? 'bg-blue-100 text-blue-800' : 'bg-gray-100 text-gray-800'
                    }`}>
                      {item.isAvailable ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  {user?.role === 'admin' && (
                    <td className="px-6 py-4 text-right">
                      <button
                        onClick={() => handleOpenModal(item)}
                        className="text-indigo-600 hover:text-indigo-900 mr-3"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(item.id)}
                        className="text-red-600 hover:text-red-900"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl">
            <h2 className="text-xl font-bold text-gray-900 mb-6">
              {editingItem ? 'Edit Item' : 'Add New Item'}
            </h2>
            
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Name</label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({...formData, name: e.target.value})}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Category</label>
                <input
                  type="text"
                  required
                  value={formData.category}
                  onChange={(e) => setFormData({...formData, category: e.target.value})}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Price (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    min="0"
                    value={formData.price}
                    onChange={(e) => setFormData({...formData, price: e.target.value})}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Stock</label>
                  <input
                    type="number"
                    required
                    min="0"
                    value={formData.stockQuantity}
                    onChange={(e) => setFormData({...formData, stockQuantity: e.target.value})}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Image URL (Optional)</label>
                <input
                  type="url"
                  value={formData.imageUrl}
                  onChange={(e) => setFormData({...formData, imageUrl: e.target.value})}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>

              <div className="flex items-center mt-4">
                <input
                  type="checkbox"
                  id="isAvailable"
                  checked={formData.isAvailable}
                  onChange={(e) => setFormData({...formData, isAvailable: e.target.checked})}
                  className="w-4 h-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500"
                />
                <label htmlFor="isAvailable" className="ml-2 text-sm text-gray-700">
                  Available for sale
                </label>
              </div>

              <div className="flex gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-2 px-4 border border-gray-300 text-gray-700 font-medium rounded-lg hover:bg-gray-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 px-4 bg-indigo-600 text-white font-medium rounded-lg hover:bg-indigo-700 transition-colors"
                >
                  {editingItem ? 'Save Changes' : 'Add Item'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
