import React, { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { Send, Paperclip, Lock, Globe, Reply } from 'lucide-react';
import api from '../api/client';
import { useAuthStore } from '../store/useAuthStore';

export default function ChatPage() {
  const { user } = useAuthStore();
  const [channels, setChannels] = useState([]);
  const [activeChannel, setActiveChannel] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [file, setFile] = useState(null);
  const [replyTo, setReplyTo] = useState(null);
  const socketRef = useRef(null);
  const endRef = useRef(null);

  useEffect(() => {
    const token = localStorage.getItem('ws_access_token');
    const socket = io('/', { auth: { token } });
    socketRef.current = socket;

    socket.on('chat:message', (msg) => {
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev, msg];
      });
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  useEffect(() => {
    api.get('/channels').then((res) => {
      const list = res.data.channels || [];
      setChannels(list);
      if (list.length) selectChannel(list[0]);
    });
  }, []);

  const selectChannel = async (ch) => {
    if (activeChannel) {
      socketRef.current?.emit('channel:leave', activeChannel.id);
    }
    setActiveChannel(ch);
    socketRef.current?.emit('channel:join', ch.id);
    const { data } = await api.get(`/channels/${ch.id}/messages`);
    setMessages(data.messages || []);
    setChannels((prev) => prev.map((c) => (c.id === ch.id ? { ...c, unread_count: 0 } : c)));
  };

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = async (e) => {
    e.preventDefault();
    if (!activeChannel || (!text.trim() && !file)) return;
    const fd = new FormData();
    fd.append('content', text);
    if (replyTo) fd.append('reply_to_id', replyTo.id);
    if (file) fd.append('attachment', file);

    await api.post(`/channels/${activeChannel.id}/messages`, fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    setText('');
    setFile(null);
    setReplyTo(null);
  };

  return (
    <div className="flex h-[calc(100vh-8rem)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      {/* Channels Sidebar */}
      <div className="w-72 shrink-0 border-r border-slate-200 bg-slate-50 flex flex-col">
        <div className="border-b border-slate-200 px-4 py-3">
          <h2 className="text-sm font-bold text-slate-900">Project Channels</h2>
          <p className="text-[11px] text-slate-500">Internal & Client spaces are isolated</p>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {channels.map((ch) => (
            <button
              key={ch.id}
              onClick={() => selectChannel(ch)}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-xs transition-colors ${
                activeChannel?.id === ch.id ? 'bg-indigo-600 text-white' : 'text-slate-700 hover:bg-slate-200/70'
              }`}
            >
              <div className="flex items-center gap-2 truncate">
                {ch.channel_type === 'internal' ? <Lock size={14} className="shrink-0" /> : <Globe size={14} className="shrink-0" />}
                <div className="truncate">
                  <p className="font-semibold truncate">{ch.project_name}</p>
                  <p className={`text-[10px] ${activeChannel?.id === ch.id ? 'text-indigo-100' : 'text-slate-500'}`}>
                    {ch.channel_type === 'internal' ? 'Internal Team Only' : 'Client Visible'}
                  </p>
                </div>
              </div>
              {ch.unread_count > 0 && (
                <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {ch.unread_count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Chat Area */}
      <div className="flex flex-1 flex-col">
        {activeChannel ? (
          <>
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{activeChannel.name}</h3>
                <p className="text-xs text-slate-500">
                  {activeChannel.channel_type === 'internal'
                    ? 'Confidential internal team discussion (Clients cannot access)'
                    : 'Shared client communication channel'}
                </p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-slate-50/40">
              {messages.map((m) => {
                const isMine = m.sender_id === user?.id;
                return (
                  <div key={m.id} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                    <div className={`max-w-lg rounded-xl px-4 py-2.5 text-sm shadow-sm ${isMine ? 'bg-indigo-600 text-white' : 'bg-white border border-slate-200 text-slate-800'}`}>
                      <div className="mb-1 flex items-center justify-between gap-4 text-[11px] opacity-80">
                        <span className="font-semibold">{m.sender_name}</span>
                        <span>{m.created_at}</span>
                      </div>
                      {m.reply_content && (
                        <div className="mb-1.5 rounded bg-black/10 px-2 py-1 text-xs italic">
                          Replying to {m.reply_sender_name}: {m.reply_content}
                        </div>
                      )}
                      <p className="whitespace-pre-wrap">{m.content}</p>
                      {m.attachments?.map((att) => (
                        <a key={att.id} href={att.file_url} target="_blank" rel="noreferrer" className="mt-1.5 block text-xs underline">
                          📎 {att.file_name}
                        </a>
                      ))}
                    </div>
                    <button
                      onClick={() => setReplyTo(m)}
                      className="mt-1 flex items-center gap-1 text-[11px] text-slate-400 hover:text-indigo-600"
                    >
                      <Reply size={11} /> Reply
                    </button>
                  </div>
                );
              })}
              <div ref={endRef} />
            </div>

            <form onSubmit={sendMessage} className="border-t border-slate-200 bg-white p-3">
              {replyTo && (
                <div className="mb-2 flex items-center justify-between rounded bg-slate-100 px-3 py-1 text-xs text-slate-600">
                  <span>Replying to <strong>{replyTo.sender_name}</strong>: {replyTo.content.slice(0, 60)}</span>
                  <button type="button" onClick={() => setReplyTo(null)} className="text-rose-600">Cancel</button>
                </div>
              )}
              {file && (
                <div className="mb-2 flex items-center justify-between rounded bg-indigo-50 px-3 py-1 text-xs text-indigo-700">
                  <span>Attachment: {file.name}</span>
                  <button type="button" onClick={() => setFile(null)} className="text-rose-600">Remove</button>
                </div>
              )}
              <div className="flex items-center gap-2">
                <label className="cursor-pointer rounded-lg p-2 text-slate-500 hover:bg-slate-100">
                  <Paperclip size={18} />
                  <input type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} className="hidden" />
                </label>
                <input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Type a message..."
                  className="input flex-1"
                />
                <button type="submit" className="btn-primary">
                  <Send size={16} /> Send
                </button>
              </div>
            </form>
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center text-sm text-slate-500">
            Select a project channel to start chatting.
          </div>
        )}
      </div>
    </div>
  );
}
