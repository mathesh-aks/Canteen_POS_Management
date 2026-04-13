import React, { useState, useEffect, useMemo } from 'react';
import { collection, onSnapshot, query, where, addDoc, writeBatch, doc, getDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { useAuth } from '../contexts/AuthContext';
import { Search, Plus, Minus, Trash2, CreditCard, Wallet, Banknote, ShoppingCart, CheckCircle, Download } from 'lucide-react';
import { clsx } from 'clsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

interface MenuItem {
  id: string;
  name: string;
  category: string;
  price: number;
  stockQuantity: number;
  isAvailable: boolean;
  imageUrl?: string;
}

interface CartItem extends MenuItem {
  cartQuantity: number;
}

interface CompletedOrder {
  id: string;
  items: CartItem[];
  totalAmount: number;
  paymentMethod: string;
  date: Date;
}

export function POS() {
  const { user } = useAuth();
  const [items, setItems] = useState<MenuItem[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isSuccessModalOpen, setIsSuccessModalOpen] = useState(false);
  const [lastOrder, setLastOrder] = useState<CompletedOrder | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi' | 'wallet'>('cash');
  const [walletUserId, setWalletUserId] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const q = query(collection(db, 'menu_items'), where('isAvailable', '==', true));
    const unsubscribe = onSnapshot(q, (snapshot) => {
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

  const filteredItems = useMemo(() => items.filter(item => 
    item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    item.category.toLowerCase().includes(searchQuery.toLowerCase())
  ), [items, searchQuery]);

  const categories = useMemo(() => Array.from(new Set(items.map(item => item.category))), [items]);

  const addToCart = (item: MenuItem) => {
    setCart(prev => {
      const existing = prev.find(i => i.id === item.id);
      if (existing) {
        if (existing.cartQuantity >= item.stockQuantity) return prev;
        return prev.map(i => i.id === item.id ? { ...i, cartQuantity: i.cartQuantity + 1 } : i);
      }
      if (item.stockQuantity <= 0) return prev;
      return [...prev, { ...item, cartQuantity: 1 }];
    });
  };

  const updateQuantity = (id: string, delta: number) => {
    setCart(prev => {
      return prev.map(item => {
        if (item.id === id) {
          const newQuantity = item.cartQuantity + delta;
          if (newQuantity > 0 && newQuantity <= item.stockQuantity) {
            return { ...item, cartQuantity: newQuantity };
          }
        }
        return item;
      }).filter(item => item.cartQuantity > 0);
    });
  };

  const removeFromCart = (id: string) => {
    setCart(prev => prev.filter(item => item.id !== id));
  };

  const totalAmount = cart.reduce((sum, item) => sum + (item.price * item.cartQuantity), 0);

  const handleCheckout = async () => {
    if (cart.length === 0) return;
    setIsProcessing(true);
    setError('');

    try {
      const batch = writeBatch(db);
      
      // If wallet payment, check and deduct balance
      if (paymentMethod === 'wallet') {
        if (!walletUserId) {
          throw new Error('Please enter a User ID for wallet payment');
        }
        const userRef = doc(db, 'users', walletUserId);
        const userSnap = await getDoc(userRef);
        
        if (!userSnap.exists()) {
          throw new Error('User not found');
        }
        
        const userData = userSnap.data();
        if (userData.walletBalance < totalAmount) {
          throw new Error('Insufficient wallet balance');
        }
        
        batch.update(userRef, {
          walletBalance: userData.walletBalance - totalAmount
        });
      }

      // Create order
      const orderRef = doc(collection(db, 'orders'));
      batch.set(orderRef, {
        cashierId: user?.uid,
        userId: paymentMethod === 'wallet' ? walletUserId : null,
        items: cart.map(item => ({
          menuItemId: item.id,
          name: item.name,
          quantity: item.cartQuantity,
          price: item.price
        })),
        totalAmount,
        paymentMethod,
        status: 'completed',
        createdAt: new Date().toISOString()
      });

      // Deduct stock and create inventory logs
      cart.forEach(item => {
        const itemRef = doc(db, 'menu_items', item.id);
        batch.update(itemRef, {
          stockQuantity: item.stockQuantity - item.cartQuantity
        });

        const logRef = doc(collection(db, 'inventoryLogs'));
        batch.set(logRef, {
          menuItemId: item.id,
          change: -item.cartQuantity,
          reason: `Order ${orderRef.id}`,
          createdAt: new Date().toISOString()
        });
      });

      await batch.commit();
      
      setLastOrder({
        id: orderRef.id,
        items: [...cart],
        totalAmount,
        paymentMethod,
        date: new Date()
      });
      
      setCart([]);
      setIsPaymentModalOpen(false);
      setWalletUserId('');
      setIsSuccessModalOpen(true);
      
    } catch (err: any) {
      setError(err.message || 'Checkout failed');
    } finally {
      setIsProcessing(false);
    }
  };

  const generatePDF = () => {
    if (!lastOrder) return;
    
    const doc = new jsPDF();
    
    // Header
    doc.setFontSize(20);
    doc.text('Canteen Receipt', 105, 20, { align: 'center' });
    
    doc.setFontSize(10);
    doc.text(`Order ID: ${lastOrder.id}`, 14, 30);
    doc.text(`Date: ${lastOrder.date.toLocaleString()}`, 14, 35);
    doc.text(`Payment Method: ${lastOrder.paymentMethod.toUpperCase()}`, 14, 40);
    doc.text(`Cashier: ${user?.name || 'Unknown'}`, 14, 45);

    // Table
    const tableData = lastOrder.items.map(item => [
      item.name,
      item.cartQuantity.toString(),
      `Rs. ${item.price.toFixed(2)}`,
      `Rs. ${(item.price * item.cartQuantity).toFixed(2)}`
    ]);

    autoTable(doc, {
      startY: 55,
      head: [['Item', 'Qty', 'Price', 'Total']],
      body: tableData,
      theme: 'striped',
      headStyles: { fillColor: [79, 70, 229] }
    });

    // Total
    const finalY = (doc as any).lastAutoTable.finalY || 55;
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text(`Total Amount: Rs. ${lastOrder.totalAmount.toFixed(2)}`, 14, finalY + 10);
    
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.text('Thank you for your purchase!', 105, finalY + 25, { align: 'center' });

    doc.save(`receipt_${lastOrder.id}.pdf`);
  };

  return (
    <div className="flex flex-col lg:flex-row h-full gap-6">
      {/* Items Section */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="mb-6 flex gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
            <input
              type="text"
              placeholder="Search menu items..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-3 rounded-xl border border-gray-200 focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all"
            />
          </div>
        </div>

        <div className="flex-1 overflow-auto">
          {categories.map(category => {
            const categoryItems = filteredItems.filter(i => i.category === category);
            if (categoryItems.length === 0) return null;
            
            return (
              <div key={category} className="mb-8">
                <h3 className="text-lg font-semibold text-gray-900 mb-4">{category}</h3>
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                  {categoryItems.map(item => (
                    <button
                      key={item.id}
                      onClick={() => addToCart(item)}
                      disabled={item.stockQuantity <= 0}
                      className={clsx(
                        "text-left p-4 rounded-2xl border transition-all active:scale-95 touch-manipulation select-none",
                        item.stockQuantity > 0 
                          ? "bg-white border-gray-200 hover:border-indigo-500 hover:shadow-md cursor-pointer" 
                          : "bg-gray-50 border-gray-200 opacity-60 cursor-not-allowed"
                      )}
                    >
                      <div className="h-32 bg-gray-100 rounded-lg mb-3 flex items-center justify-center overflow-hidden">
                        {item.imageUrl ? (
                          <img src={item.imageUrl} alt={item.name} className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-gray-400 text-sm">No Image</span>
                        )}
                      </div>
                      <h4 className="font-medium text-gray-900 truncate">{item.name}</h4>
                      <div className="flex justify-between items-center mt-2">
                        <span className="text-indigo-600 font-bold">₹{item.price.toFixed(2)}</span>
                        <span className={clsx(
                          "text-xs font-medium px-2 py-1 rounded-full",
                          item.stockQuantity > 10 ? "bg-green-100 text-green-700" :
                          item.stockQuantity > 0 ? "bg-yellow-100 text-yellow-700" :
                          "bg-red-100 text-red-700"
                        )}>
                          {item.stockQuantity} left
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Cart Sidebar */}
      <div className="w-full lg:w-96 bg-white rounded-2xl shadow-sm border border-gray-200 flex flex-col overflow-hidden shrink-0">
        <div className="p-4 border-b border-gray-200 bg-gray-50">
          <h2 className="text-lg font-bold text-gray-900">Current Order</h2>
        </div>
        
        <div className="flex-1 overflow-auto p-4 space-y-4">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-gray-400">
              <ShoppingCart className="w-12 h-12 mb-2 opacity-20" />
              <p>Cart is empty</p>
            </div>
          ) : (
            cart.map(item => (
              <div key={item.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-xl">
                <div className="flex-1 min-w-0 mr-4">
                  <h4 className="font-medium text-gray-900 truncate">{item.name}</h4>
                  <p className="text-indigo-600 font-medium">₹{(item.price * item.cartQuantity).toFixed(2)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex items-center bg-white rounded-xl border border-gray-200 shadow-sm">
                    <button 
                      onClick={() => updateQuantity(item.id, -1)}
                      className="w-10 h-10 flex items-center justify-center text-gray-600 active:bg-gray-100 rounded-l-xl transition-colors touch-manipulation"
                    >
                      <Minus className="w-5 h-5" />
                    </button>
                    <span className="w-10 text-center font-bold text-gray-900">{item.cartQuantity}</span>
                    <button 
                      onClick={() => updateQuantity(item.id, 1)}
                      className="w-10 h-10 flex items-center justify-center text-gray-600 active:bg-gray-100 rounded-r-xl transition-colors touch-manipulation"
                    >
                      <Plus className="w-5 h-5" />
                    </button>
                  </div>
                  <button 
                    onClick={() => removeFromCart(item.id)}
                    className="w-10 h-10 flex items-center justify-center text-red-500 active:bg-red-50 rounded-xl transition-colors touch-manipulation"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="p-4 border-t border-gray-200 bg-gray-50">
          <div className="flex justify-between items-center mb-4">
            <span className="text-gray-600 font-medium">Total</span>
            <span className="text-2xl font-bold text-gray-900">₹{totalAmount.toFixed(2)}</span>
          </div>
          <button
            onClick={() => setIsPaymentModalOpen(true)}
            disabled={cart.length === 0}
            className="w-full py-3 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-300 text-white font-medium rounded-xl transition-colors"
          >
            Checkout
          </button>
        </div>
      </div>

      {/* Payment Modal */}
      {isPaymentModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl">
            <h2 className="text-xl font-bold text-gray-900 mb-6">Complete Payment</h2>
            
            <div className="mb-6">
              <div className="text-sm text-gray-500 mb-1">Amount Due</div>
              <div className="text-3xl font-bold text-indigo-600">₹{totalAmount.toFixed(2)}</div>
            </div>

            <div className="space-y-3 mb-6">
              <button
                onClick={() => setPaymentMethod('cash')}
                className={clsx(
                  "w-full flex items-center p-5 rounded-2xl border-2 transition-all active:scale-95 touch-manipulation",
                  paymentMethod === 'cash' ? "border-indigo-600 bg-indigo-50" : "border-gray-200 hover:border-indigo-200"
                )}
              >
                <Banknote className={clsx("w-6 h-6 mr-3", paymentMethod === 'cash' ? "text-indigo-600" : "text-gray-400")} />
                <span className="font-medium text-gray-900">Cash</span>
              </button>
              
              <button
                onClick={() => setPaymentMethod('upi')}
                className={clsx(
                  "w-full flex items-center p-5 rounded-2xl border-2 transition-all active:scale-95 touch-manipulation",
                  paymentMethod === 'upi' ? "border-indigo-600 bg-indigo-50" : "border-gray-200 hover:border-indigo-200"
                )}
              >
                <CreditCard className={clsx("w-6 h-6 mr-3", paymentMethod === 'upi' ? "text-indigo-600" : "text-gray-400")} />
                <span className="font-medium text-gray-900">UPI / QR</span>
              </button>

              <button
                onClick={() => setPaymentMethod('wallet')}
                className={clsx(
                  "w-full flex items-center p-5 rounded-2xl border-2 transition-all active:scale-95 touch-manipulation",
                  paymentMethod === 'wallet' ? "border-indigo-600 bg-indigo-50" : "border-gray-200 hover:border-indigo-200"
                )}
              >
                <Wallet className={clsx("w-6 h-6 mr-3", paymentMethod === 'wallet' ? "text-indigo-600" : "text-gray-400")} />
                <span className="font-medium text-gray-900">Student/Employee Wallet</span>
              </button>
            </div>

            {paymentMethod === 'wallet' && (
              <div className="mb-6">
                <label className="block text-sm font-medium text-gray-700 mb-1">User ID</label>
                <input
                  type="text"
                  value={walletUserId}
                  onChange={(e) => setWalletUserId(e.target.value)}
                  placeholder="Enter User UID"
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none"
                />
              </div>
            )}

            {error && (
              <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-lg text-sm">
                {error}
              </div>
            )}

            <div className="flex gap-3">
              <button
                onClick={() => setIsPaymentModalOpen(false)}
                className="flex-1 py-3 px-4 border border-gray-300 text-gray-700 font-medium rounded-xl hover:bg-gray-50 transition-colors"
                disabled={isProcessing}
              >
                Cancel
              </button>
              <button
                onClick={handleCheckout}
                disabled={isProcessing || (paymentMethod === 'wallet' && !walletUserId)}
                className="flex-1 py-3 px-4 bg-indigo-600 text-white font-medium rounded-xl hover:bg-indigo-700 disabled:bg-indigo-300 transition-colors flex justify-center items-center"
              >
                {isProcessing ? (
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                ) : (
                  'Confirm Payment'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Success Modal */}
      {isSuccessModalOpen && lastOrder && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-8 shadow-xl text-center">
            <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <CheckCircle className="w-8 h-8 text-green-600" />
            </div>
            <h2 className="text-2xl font-bold text-gray-900 mb-2">Payment Successful!</h2>
            <p className="text-gray-500 mb-6">Order ID: {lastOrder.id.slice(0, 8).toUpperCase()}</p>
            
            <div className="bg-gray-50 rounded-xl p-4 mb-6">
              <div className="text-sm text-gray-500 mb-1">Total Amount Paid</div>
              <div className="text-3xl font-bold text-gray-900">₹{lastOrder.totalAmount.toFixed(2)}</div>
            </div>

            <div className="space-y-3">
              <button
                onClick={generatePDF}
                className="w-full py-3 px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-xl transition-colors flex justify-center items-center"
              >
                <Download className="w-5 h-5 mr-2" />
                Download PDF Receipt
              </button>
              <button
                onClick={() => setIsSuccessModalOpen(false)}
                className="w-full py-3 px-4 border border-gray-300 text-gray-700 font-medium rounded-xl hover:bg-gray-50 transition-colors"
              >
                New Order
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
