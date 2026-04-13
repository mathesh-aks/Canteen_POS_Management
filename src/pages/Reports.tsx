import React, { useState, useEffect } from 'react';
import { collection, query, onSnapshot, orderBy } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { format, parseISO, startOfDay, isSameDay } from 'date-fns';
import { TrendingUp, ShoppingBag, CreditCard, Banknote, Wallet, Sparkles } from 'lucide-react';
import { generateSalesInsights } from '../services/aiService';
import Markdown from 'react-markdown';

interface Order {
  id: string;
  totalAmount: number;
  paymentMethod: string;
  status: string;
  createdAt: string;
  items: { name: string; quantity: number; price: number }[];
}

const COLORS = ['#4f46e5', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];

export function Reports() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [aiInsights, setAiInsights] = useState<string | null>(null);
  const [isGeneratingInsights, setIsGeneratingInsights] = useState(false);

  useEffect(() => {
    const q = query(collection(db, 'orders'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const ordersList: Order[] = [];
      snapshot.forEach((doc) => {
        ordersList.push({ id: doc.id, ...doc.data() } as Order);
      });
      setOrders(ordersList);
      setLoading(false);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'orders');
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const handleGenerateInsights = async () => {
    if (orders.length === 0) return;
    setIsGeneratingInsights(true);
    try {
      const insights = await generateSalesInsights(orders);
      setAiInsights(insights);
    } catch (error) {
      console.error(error);
      setAiInsights("Failed to generate insights. Please try again later.");
    } finally {
      setIsGeneratingInsights(false);
    }
  };

  if (loading) {
    return <div className="flex justify-center p-8"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div></div>;
  }

  const completedOrders = orders.filter(o => o.status === 'completed');
  
  // Today's stats
  const today = new Date();
  const todaysOrders = completedOrders.filter(o => isSameDay(parseISO(o.createdAt), today));
  const todaysRevenue = todaysOrders.reduce((sum, o) => sum + o.totalAmount, 0);

  // Payment Method Breakdown
  const paymentStats = completedOrders.reduce((acc, order) => {
    acc[order.paymentMethod] = (acc[order.paymentMethod] || 0) + order.totalAmount;
    return acc;
  }, {} as Record<string, number>);

  const paymentData = Object.keys(paymentStats).map(key => ({
    name: key.toUpperCase(),
    value: paymentStats[key]
  }));

  // Item Sales Analytics
  const itemStats = completedOrders.reduce((acc, order) => {
    order.items.forEach(item => {
      if (!acc[item.name]) {
        acc[item.name] = { name: item.name, quantity: 0, revenue: 0 };
      }
      acc[item.name].quantity += item.quantity;
      acc[item.name].revenue += item.quantity * item.price;
    });
    return acc;
  }, {} as Record<string, { name: string; quantity: number; revenue: number }>);

  const topItems: { name: string; quantity: number; revenue: number }[] = (Object.values(itemStats) as { name: string; quantity: number; revenue: number }[])
    .sort((a, b) => b.quantity - a.quantity)
    .slice(0, 5);

  // Daily Revenue (Last 7 Days)
  const dailyRevenue = completedOrders.reduce((acc, order) => {
    const date = format(parseISO(order.createdAt), 'MMM dd');
    acc[date] = (acc[date] || 0) + order.totalAmount;
    return acc;
  }, {} as Record<string, number>);

  const revenueData = Object.keys(dailyRevenue)
    .slice(0, 7)
    .reverse()
    .map(date => ({
      date,
      revenue: dailyRevenue[date]
    }));

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Dashboard & Reports</h1>
        <button
          onClick={handleGenerateInsights}
          disabled={isGeneratingInsights || orders.length === 0}
          className="flex items-center px-4 py-2 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white rounded-lg transition-all disabled:opacity-50 font-medium shadow-sm"
        >
          {isGeneratingInsights ? (
            <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin mr-2"></div>
          ) : (
            <Sparkles className="w-5 h-5 mr-2" />
          )}
          {isGeneratingInsights ? 'Analyzing Data...' : 'Generate AI Insights'}
        </button>
      </div>

      {aiInsights && (
        <div className="bg-gradient-to-br from-indigo-50 to-purple-50 rounded-2xl p-6 shadow-sm border border-indigo-100 mb-6">
          <div className="flex items-center mb-4">
            <Sparkles className="w-6 h-6 text-indigo-600 mr-2" />
            <h3 className="text-lg font-bold text-indigo-900">AI Sales Insights & Predictions</h3>
          </div>
          <div className="prose prose-indigo max-w-none text-gray-700 text-sm">
            <Markdown>{aiInsights}</Markdown>
          </div>
        </div>
      )}

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-200">
          <div className="flex items-center justify-between mb-4">
            <div className="w-12 h-12 bg-indigo-50 rounded-xl flex items-center justify-center">
              <TrendingUp className="w-6 h-6 text-indigo-600" />
            </div>
          </div>
          <p className="text-sm font-medium text-gray-500">Today's Revenue</p>
          <h3 className="text-3xl font-bold text-gray-900">₹{todaysRevenue.toFixed(2)}</h3>
        </div>

        <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-200">
          <div className="flex items-center justify-between mb-4">
            <div className="w-12 h-12 bg-green-50 rounded-xl flex items-center justify-center">
              <ShoppingBag className="w-6 h-6 text-green-600" />
            </div>
          </div>
          <p className="text-sm font-medium text-gray-500">Today's Orders</p>
          <h3 className="text-3xl font-bold text-gray-900">{todaysOrders.length}</h3>
        </div>

        <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-200">
          <div className="flex items-center justify-between mb-4">
            <div className="w-12 h-12 bg-purple-50 rounded-xl flex items-center justify-center">
              <Wallet className="w-6 h-6 text-purple-600" />
            </div>
          </div>
          <p className="text-sm font-medium text-gray-500">Total Revenue (All Time)</p>
          <h3 className="text-3xl font-bold text-gray-900">
            ₹{completedOrders.reduce((sum, o) => sum + o.totalAmount, 0).toFixed(2)}
          </h3>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Revenue Chart */}
        <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-200">
          <h3 className="text-lg font-bold text-gray-900 mb-6">Revenue (Last 7 Days)</h3>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={revenueData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fill: '#6b7280' }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: '#6b7280' }} tickFormatter={(value) => `₹${value}`} />
                <Tooltip cursor={{ fill: '#f3f4f6' }} contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }} />
                <Bar dataKey="revenue" fill="#4f46e5" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Payment Methods */}
        <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-200">
          <h3 className="text-lg font-bold text-gray-900 mb-6">Revenue by Payment Method</h3>
          <div className="h-72 flex items-center justify-center">
            {paymentData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={paymentData}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={100}
                    paddingAngle={5}
                    dataKey="value"
                  >
                    {paymentData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value: number) => `₹${value.toFixed(2)}`} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-gray-500">No data available</p>
            )}
          </div>
          <div className="flex justify-center gap-4 mt-4">
            {paymentData.map((entry, index) => (
              <div key={entry.name} className="flex items-center text-sm text-gray-600">
                <div className="w-3 h-3 rounded-full mr-2" style={{ backgroundColor: COLORS[index % COLORS.length] }}></div>
                {entry.name}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Top Items */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-200">
        <h3 className="text-lg font-bold text-gray-900 mb-6">Top Selling Items</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-gray-500">
            <thead className="text-xs text-gray-700 uppercase bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-6 py-4">Item Name</th>
                <th className="px-6 py-4">Quantity Sold</th>
                <th className="px-6 py-4 text-right">Revenue Generated</th>
              </tr>
            </thead>
            <tbody>
              {topItems.map((item, index) => (
                <tr key={index} className="bg-white border-b border-gray-100 hover:bg-gray-50">
                  <td className="px-6 py-4 font-medium text-gray-900">{item.name}</td>
                  <td className="px-6 py-4">{item.quantity}</td>
                  <td className="px-6 py-4 text-right font-medium text-gray-900">₹{item.revenue.toFixed(2)}</td>
                </tr>
              ))}
              {topItems.length === 0 && (
                <tr>
                  <td colSpan={3} className="px-6 py-8 text-center text-gray-500">No sales data available</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
