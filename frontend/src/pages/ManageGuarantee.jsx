import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAppStore } from '../store/useAppStore.js';
import { api } from '../services/api.js';
import { fmtRM, scoreClass, tierFromScore } from '../lib/format.js';
import SubHeader from '../components/SubHeader.jsx';
import Avatar from '../components/Avatar.jsx';

export default function ManageGuarantee() {
  const { id } = useParams();
  const navigate = useNavigate();
  const userId = useAppStore(s => s.userId);
  const showToast = useAppStore(s => s.showToast);
  const [member, setMember] = useState(null);
  const [loans, setLoans] = useState([]);
  const [strength, setStrength] = useState(null);
  const [path, setPath] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const u = await api.getUser(id);
        setMember(u);
        const l = await api.loansForUser(id);
        setLoans(l);
        const s = await api.trustStrength(id);
        setStrength(s);
        // Lookup graph path (1- or 2-hop) from current viewer to this member
        const net = await api.trustNetwork(userId);
        const direct = net.direct.find(d => d.id === id);
        if (direct) setPath(['You', direct.name]);
        else {
          const ext = net.extended.find(e => e.id === id);
          if (ext) {
            const via = net.direct.find(d => d.id === ext.via);
            setPath(['You', via?.name || '?', ext.name]);
          }
        }
      } catch (e) { showToast(e.message); }
    })();
  }, [id, userId]);

  if (!member) return <div style={{ padding: 40, color: '#888' }}>Loading…</div>;

  const score = member.trust_score;

  return (
    <>
      <SubHeader title="Member Details" back="/network" />

      {/* Header card */}
      <div className="card" style={{ margin: '14px 16px', padding: 18 }}>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center', paddingBottom: 14, borderBottom: '1px solid var(--tng-line)', marginBottom: 14 }}>
          <Avatar user={member} size={60} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: 'Sora,sans-serif', fontSize: 18, fontWeight: 700, marginBottom: 6 }}>{member.name}</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <span className="role-tag-mini guarantee">Member</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, background: 'rgba(31,179,107,.12)', color: 'var(--tng-success)', fontSize: 9, fontWeight: 700, padding: '2px 6px', borderRadius: 6, textTransform: 'uppercase', letterSpacing: .5 }}>
                <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="m5 12 5 5L20 7"/></svg>
                eKYC Verified
              </span>
            </div>
          </div>
        </div>
        <Info k="Phone" v={member.phone} />
        <Info k="Email" v={member.email} />
        <Info k="Trust Tier" v={tierFromScore(score)} />
        <Info k="Borrowing Power" v={fmtRM(member.borrowing_power || 0)} />
        {path && <Info k="Trust Path" v={path.join(' → ')} />}
      </div>

      {/* Score */}
      <div className="card" style={{ margin: '14px 16px', padding: 18, background: 'linear-gradient(135deg, rgba(26,79,190,.04), rgba(91,63,217,.04))' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ width: 90, height: 90, position: 'relative' }}>
            <svg viewBox="0 0 100 100" style={{ width: '100%', height: '100%', transform: 'rotate(-90deg)' }}>
              <defs>
                <linearGradient id="manGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#FFD500"/><stop offset="100%" stopColor="#1FB36B"/>
                </linearGradient>
              </defs>
              <circle cx="50" cy="50" r="42" fill="none" stroke="var(--tng-line)" strokeWidth="7"/>
              <circle cx="50" cy="50" r="42" fill="none" stroke="url(#manGrad)" strokeWidth="7" strokeLinecap="round" strokeDasharray="264" strokeDashoffset={264 - (score / 850) * 264}/>
            </svg>
            <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', fontFamily: 'Sora,sans-serif' }}>
              <b className={`score-num ${scoreClass(score)}`} style={{ fontSize: 24, fontWeight: 800 }}>{score}</b>
              <span style={{ fontSize: 9, color: 'var(--tng-text-muted)', marginTop: 2 }}>/ 850</span>
            </div>
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'inline-block', background: 'var(--tng-success)', color: '#fff', fontFamily: 'Sora,sans-serif', fontSize: 11, fontWeight: 700, padding: '4px 10px', borderRadius: 10, letterSpacing: .5, marginBottom: 8 }}>{tierFromScore(score)}</div>
            <div style={{ fontSize: 12, color: 'var(--tng-text-muted)' }}>
              Trust Strength: <b style={{ color: 'var(--tng-text)' }}>{strength ? strength.strength : '—'}</b>
              <br/>Direct links: <b style={{ color: 'var(--tng-text)' }}>{strength?.links ?? 0}</b>
            </div>
          </div>
        </div>
      </div>

      {/* Loan history */}
      <div className="card" style={{ margin: '14px 16px', padding: 14 }}>
        <div style={{ fontFamily: 'Sora,sans-serif', fontSize: 12, fontWeight: 700, color: 'var(--tng-text-muted)', textTransform: 'uppercase', letterSpacing: 1.2, marginBottom: 10 }}>Loan History</div>
        {loans.length === 0 && <div style={{ color: 'var(--tng-text-muted)', fontSize: 12, textAlign: 'center', padding: 12 }}>No loans yet.</div>}
        {loans.map(l => (
          <div key={l.id} style={{ background: 'var(--tng-bg)', borderRadius: 12, padding: 12, marginBottom: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <div style={{ fontFamily: 'Sora,sans-serif', fontSize: 14, fontWeight: 700 }}>{fmtRM(l.amount)}</div>
              <span className={`status-badge ${l.status === 'active' ? 'ontime' : l.status === 'pending' ? 'pending' : l.status === 'repaid' ? 'completed' : 'overdue'}`}>{l.status}</span>
            </div>
            <div style={{ fontSize: 11, color: 'var(--tng-text-muted)' }}>
              {l.term_months}-month plan · {l.purpose || 'Personal'}
            </div>
          </div>
        ))}
      </div>

      <div style={{ margin: '14px 16px', display: 'flex', gap: 8 }}>
        <button onClick={() => { showToast('Saved'); navigate('/network'); }} style={{ flex: 1, padding: 11, background: 'var(--tng-blue)', color: '#fff', border: 'none', borderRadius: 10, fontFamily: 'Sora,sans-serif', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Done</button>
      </div>

      <div className="bottom-spacer" style={{ height: 90 }} />
    </>
  );
}

function Info({ k, v }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13, padding: '4px 0' }}>
      <span style={{ color: 'var(--tng-text-muted)', fontWeight: 500 }}>{k}</span>
      <span style={{ fontWeight: 600, color: 'var(--tng-text)', textAlign: 'right', maxWidth: '60%', wordBreak: 'break-word' }}>{v || '—'}</span>
    </div>
  );
}
