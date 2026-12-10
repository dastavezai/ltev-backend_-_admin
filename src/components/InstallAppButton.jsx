import { useState } from 'react';
import { Download, Smartphone, Share, MoreVertical, X } from 'lucide-react';
import { usePwaInstall } from '../utils/pwaInstall';

export default function InstallAppButton({ variant = 'pill', collapsed = false }) {
  const { isStandalone, isIos, canNativePrompt, installApp } = usePwaInstall();
  const [helpModal, setHelpModal] = useState(null); // null | 'ios' | 'manual'

  if (isStandalone) return null;

  const handleClick = async (e) => {
    if (e && e.stopPropagation) e.stopPropagation();
    const res = await installApp();
    if (res?.status === 'ios_instructions') {
      setHelpModal('ios');
    } else if (res?.status === 'manual_instructions') {
      setHelpModal('manual');
    }
  };

  const renderTrigger = () => {
    if (variant === 'sidebar') {
      return (
        <button
          type="button"
          onClick={handleClick}
          title="Install Mobile App"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: collapsed ? 'center' : 'flex-start',
            gap: '12px',
            width: '100%',
            padding: collapsed ? '12px 0' : '12px 16px',
            background: 'rgba(56, 189, 248, 0.14)',
            border: '1px solid rgba(56, 189, 248, 0.35)',
            color: '#38bdf8',
            fontWeight: '700',
            cursor: 'pointer',
            borderRadius: '12px',
            marginBottom: '8px',
            transition: 'background 0.2s'
          }}
        >
          <Download size={18} />
          {!collapsed && (
            <span style={{ fontSize: '14px', whiteSpace: 'nowrap' }}>
              {canNativePrompt ? 'Install App' : 'Get Mobile App'}
            </span>
          )}
        </button>
      );
    }

    if (variant === 'topbar') {
      return (
        <button
          type="button"
          onClick={handleClick}
          title="Install Mobile App"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            background: '#0ea5e9',
            border: 'none',
            color: '#ffffff',
            padding: '6px 10px',
            borderRadius: '7px',
            fontSize: '11.5px',
            fontWeight: '700',
            cursor: 'pointer',
            whiteSpace: 'nowrap'
          }}
        >
          <Download size={13} />
          <span>Install</span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={handleClick}
        title="Install LocalToto App to Home Screen"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '5px',
          background: '#0f172a',
          border: 'none',
          color: '#ffffff',
          padding: '6px 11px',
          borderRadius: '7px',
          fontSize: '11.5px',
          fontWeight: '700',
          cursor: 'pointer',
          whiteSpace: 'nowrap'
        }}
      >
        <Download size={13} />
        <span>Install App</span>
      </button>
    );
  };

  return (
    <>
      {renderTrigger()}
      {helpModal && (
        <div
          onClick={() => setHelpModal(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 500,
            padding: '16px'
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#ffffff',
              color: '#0f172a',
              borderRadius: '14px',
              padding: '20px',
              width: '100%',
              maxWidth: '380px',
              boxShadow: '0 20px 35px rgba(0,0,0,0.25)'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: '800', fontSize: '15px' }}>
                <Smartphone size={18} color="#0284c7" />
                Install LT Admin App
              </div>
              <button
                type="button"
                onClick={() => setHelpModal(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={18} />
              </button>
            </div>

            {helpModal === 'ios' || isIos ? (
              <div style={{ fontSize: '13px', color: '#334155', lineHeight: 1.55 }}>
                <p style={{ marginBottom: '10px' }}>To install LT Admin on your iPhone / iPad:</p>
                <ol style={{ paddingLeft: '18px', margin: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <li>Tap the <strong>Share <Share size={13} style={{ verticalAlign: 'middle' }} /></strong> button in Safari.</li>
                  <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                  <li>Tap <strong>Add</strong> in the top-right corner.</li>
                </ol>
              </div>
            ) : (
              <div style={{ fontSize: '13px', color: '#334155', lineHeight: 1.55 }}>
                <p style={{ marginBottom: '10px' }}>To install LT Admin as a mobile/desktop app:</p>
                <ol style={{ paddingLeft: '18px', margin: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <li>Open Chrome / Edge over <strong>HTTPS</strong> (or localhost) and tap the <strong><MoreVertical size={13} style={{ verticalAlign: 'middle' }} /> Menu</strong> button.</li>
                  <li>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                </ol>
              </div>
            )}

            <button
              type="button"
              onClick={() => setHelpModal(null)}
              style={{
                marginTop: '16px',
                width: '100%',
                padding: '9px',
                borderRadius: '8px',
                border: 'none',
                background: '#0f172a',
                color: '#ffffff',
                fontWeight: '700',
                fontSize: '13px',
                cursor: 'pointer'
              }}
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
}
