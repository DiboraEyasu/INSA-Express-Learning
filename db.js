/**
 * TinyPG — a small PostgreSQL connector written with ONLY Node.js built-ins.
 * No npm packages needed, so it works completely offline.
 *
 * It speaks the PostgreSQL wire protocol (v3) over TCP and supports
 * SCRAM-SHA-256, MD5 and cleartext password authentication.
 *
 * If you ever get internet again, the standard replacement is:
 *   npm install pg
 * Then in models/ swap `require('../db')` for `pg` (see BACKEND_SETUP_GUIDE.md).
 */

const net = require('net')
const crypto = require('crypto')

class TinyPG {
  constructor(config) {
    this.host = config.host || '127.0.0.1'
    this.port = config.port || 5432
    this.user = config.user || 'postgres'
    this.password = config.password || ''
    this.database = config.database || this.user

    this.socket = null
    this.buf = Buffer.alloc(0)
    this.phase = 'startup' // 'startup' | 'welcome' | 'ready'
    this.connected = false
    this._connectResolve = null
    this._connectReject = null
    this._queryResolve = null
    this._queryReject = null
    this._currentResult = null

    // SCRAM state
    this._clientFirstBare = null
    this._serverFirst = null
    this._nonce = null
  }

  // ---------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------

  /** Open the connection and authenticate. Returns a Promise. */
  connect() {
    return new Promise((resolve, reject) => {
      this._connectResolve = resolve
      this._connectReject = reject

      this.socket = net.connect(this.port, this.host)
      this.socket.setNoDelay(true)

      this.socket.on('connect', () => this._sendStartup())
      this.socket.on('data', chunk => this._onData(chunk))
      this.socket.on('error', err => {
        this._connectReject = this._connectReject || reject
        if (this.phase === 'startup') {
          this._connectReject(err)
        } else if (this._queryReject) {
          this._queryReject(err)
        }
      })
      this.socket.on('close', () => {
        if (this.phase === 'startup' || !this.connected) {
          this._connectReject && this._connectReject(new Error('Connection closed before authentication completed'))
        } else if (this._queryReject) {
          this._queryReject(new Error('Database connection closed'))
        }
      })
    })
  }

  /**
   * Run a single SQL statement (or several separated by ';').
   * Returns a Promise that resolves to:
   *   { rows: [...], rowCount: n } for SELECT-like statements, or
   *   { command: 'INSERT 0 1', rowCount: n } otherwise.
   */
  query(sql) {
    return new Promise((resolve, reject) => {
      if (!this.connected) {
        return reject(new Error('Not connected to the database. Call db.connect() first.'))
      }
      this._queryResolve = resolve
      this._queryReject = reject
      this._currentResult = { rows: [], rowCount: 0, command: '' }

      const body = Buffer.from(sql, 'utf8')
      const msg = Buffer.alloc(5 + body.length + 1)
      msg.writeUInt8(0x51, 0)                        // 'Q' = Query message
      msg.writeUInt32BE(body.length + 4 + 1, 1)       // length: self + string + null terminator
      body.copy(msg, 5)
      msg.writeUInt8(0, 5 + body.length)             // null terminator
      this.socket.write(msg)
    })
  }

  /** Close the connection. */
  end() {
    if (this.socket) {
      this.socket.end()
    }
  }

  // ---------------------------------------------------------------------
  // Startup / authentication
  // ---------------------------------------------------------------------

  _sendStartup() {
    const params = {
      user: this.user,
      database: this.database,
      client_encoding: 'UTF8'
    }
    const body = this._buildStartupBody(params)
    // StartupMessage layout:
    //   int32 length   (includes the length field itself = protocol + params + 4)
    //   int32 protocol version (3.0)
    //   key\0value\0 ... key\0value\0\0
    const totalLen = 8 + body.length   // length field(4) + protocol code(4) + params
    const msg = Buffer.alloc(4 + 4 + body.length)
    msg.writeUInt32BE(totalLen, 0)
    msg.writeUInt32BE(196608, 4)       // protocol 3.0
    body.copy(msg, 8)
    this.socket.write(msg)
  }

  _buildStartupBody(params) {
    const parts = []
    for (const key of Object.keys(params)) {
      parts.push(Buffer.from(key, 'utf8'))
      parts.push(Buffer.alloc(1)) // '\0' separator (one zero byte!)
      parts.push(Buffer.from(String(params[key]), 'utf8'))
      parts.push(Buffer.alloc(1))
    }
    parts.push(Buffer.alloc(1)) // trailing terminator (one zero byte)
    return Buffer.concat(parts)
  }

  _sendPassword(authType, extra) {
    if (authType === 3) {
      // CleartextPassword
      const pwd = Buffer.from(this.password, 'utf8')
      const msg = Buffer.alloc(5 + pwd.length + 1)
      msg.writeUInt8(0x70, 0) // 'p'
      msg.writeUInt32BE(pwd.length + 4 + 1, 1)
      pwd.copy(msg, 5)
      msg.writeUInt8(0, 5 + pwd.length)
      this.socket.write(msg)
    } else if (authType === 5) {
      // MD5Password: 'md5' + md5(md5(password + user) + salt)
      const salt = extra
      const inner = crypto.createHash('md5').update(this.password + this.user).digest('hex')
      const outer = crypto.createHash('md5').update(inner + salt.toString('binary')).digest('hex')
      const token = Buffer.from('md5' + outer, 'utf8')
      const msg = Buffer.alloc(5 + token.length + 1)
      msg.writeUInt8(0x70, 0)
      msg.writeUInt32BE(token.length + 4 + 1, 1)
      token.copy(msg, 5)
      msg.writeUInt8(0, 5 + token.length)
      this.socket.write(msg)
    }
  }

  // --- SCRAM-SHA-256 ------------------------------------------------

  _startScram() {
    this._nonce = crypto.randomBytes(18).toString('base64')
    // client-first-message:  gs2-header "n,," + "n=<authzid>,r=<nonce>"
    this._clientFirstBare = 'n=,r=' + this._nonce
    const clientFirstMessage = 'n,,' + this._clientFirstBare
    const mechanism = Buffer.from('SCRAM-SHA-256', 'utf8')
    const initial = Buffer.from(clientFirstMessage, 'utf8')

    const msg = Buffer.alloc(5 + mechanism.length + 1 + 4 + initial.length)
    msg.writeUInt8(0x70, 0)                                     // 'p'
    msg.writeUInt32BE(4 + mechanism.length + 1 + 4 + initial.length, 1)
    mechanism.copy(msg, 5)
    msg.writeUInt8(0, 5 + mechanism.length)
    msg.writeUInt32BE(initial.length, 5 + mechanism.length + 1)
    initial.copy(msg, 5 + mechanism.length + 1 + 4)
    this.socket.write(msg)
  }

  _handleSaslContinue(payload) {
    // payload is a string like: r=<nonce>,s=<salt b64>,i=<iterations>
    this._serverFirst = payload.toString('utf8')
    const parts = {}
    for (const piece of this._serverFirst.split(',')) {
      const idx = piece.indexOf('=')
      parts[piece.slice(0, idx)] = piece.slice(idx + 1)
    }
    const salt = Buffer.from(parts.s, 'base64')
    const iterations = parseInt(parts.i, 10)

    const saltedPassword = crypto.pbkdf2Sync(this.password, salt, iterations, 32, 'sha256')
    const clientKey = crypto.createHmac('sha256', saltedPassword).update('Client Key').digest()
    const storedKey = crypto.createHash('sha256').update(clientKey).digest()

    const clientFinalWithoutProof = 'c=biws,r=' + parts.r
    const authMessage = this._clientFirstBare + ',' + this._serverFirst + ',' + clientFinalWithoutProof

    const clientSignature = crypto.createHmac('sha256', storedKey).update(authMessage).digest()
    const clientProof = this._xorBuffers(clientKey, clientSignature)
    const clientFinalMessage = clientFinalWithoutProof + ',p=' + clientProof.toString('base64')

    const body = Buffer.from(clientFinalMessage, 'utf8')
    const msg = Buffer.alloc(5 + body.length)
    msg.writeUInt8(0x70, 0)
    msg.writeUInt32BE(4 + body.length, 1)
    body.copy(msg, 5)
    this.socket.write(msg)
  }

  _xorBuffers(a, b) {
    const out = Buffer.alloc(a.length)
    for (let i = 0; i < a.length; i++) out[i] = a[i] ^ b[i]
    return out
  }

  // ---------------------------------------------------------------------
  // Message reading
  // ---------------------------------------------------------------------

  _onData(chunk) {
    this.buf = Buffer.concat([this.buf, chunk])
    this._process()
  }

  _process() {
    while (true) {
      if (this.buf.length < 5) return // not enough for a header yet
      const type = this.buf.readUInt8(0)
      const length = this.buf.readUInt32BE(1)
      if (this.buf.length < 1 + length) return // full message not arrived yet
      const payload = this.buf.slice(5, 1 + length)
      this.buf = this.buf.slice(1 + length)
      this._handleMessage(type, payload)
      if (type === 0x5a && this.phase === 'ready') return // ReadyForQuery consumed in handler
    }
  }

  _handleMessage(type, payload) {
    if (type === 0x45) {
      // 'E' ErrorResponse
      const message = this._parseError(payload)
      const err = new Error(message)
      if (this.phase === 'startup') {
        this.phase = 'error'
        this._connectReject && this._connectReject(err)
      } else if (this._queryReject) {
        const reject = this._queryReject
        this._queryReject = null
        reject(err)
      }
      return
    }

    if (this.phase === 'startup') {
      this._handleStartupMessage(type, payload)
    } else if (this.phase === 'welcome') {
      if (type === 0x53) {
        // 'S' ParameterStatus — ignore during startup
      } else if (type === 0x5a) {
        // 'Z' ReadyForQuery — connection is fully ready
        this.phase = 'ready'
        this.connected = true
        this._connectResolve && this._connectResolve(this)
      } else if (type === 0x4e) {
        // 'N' Notice — ignore
      }
    } else if (this.phase === 'ready') {
      this._handleQueryMessage(type, payload)
    }
  }

  _handleStartupMessage(type, payload) {
    if (type === 0x52) {
      // 'R' AuthenticationRequest
      const authType = payload.readUInt32BE(0)
      if (authType === 0) {
        // AuthenticationOk
        this.phase = 'welcome'
      } else if (authType === 3) {
        this._sendPassword(3)
      } else if (authType === 5) {
        this._sendPassword(5, payload.slice(4))
      } else if (authType === 10) {
        // SASL — find our mechanism in the offered list
        this._startScram()
      } else if (authType === 11) {
        // SASLContinue — body is int32 authType + the server-first string
        this._handleSaslContinue(payload.slice(4))
      } else if (authType === 12) {
        // SASLFinal — server signature, we can skip verification
        this.phase = 'welcome'
      }
    } else if (type === 0x53) {
      // 'S' ParameterStatus during startup — ignore
    } else if (type === 0x4e) {
      // 'N' Notice — ignore
    } else if (type === 0x45) {
      // handled above
    }
  }

  _handleQueryMessage(type, payload) {
    const result = this._currentResult
    if (type === 0x54) {
      // 'T' RowDescription — remember column names
      result.fields = []
      let offset = 2
      const fieldCount = payload.readUInt16BE(0)
      for (let i = 0; i < fieldCount; i++) {
        let end = payload.indexOf(0, offset)
        const name = payload.slice(offset, end).toString('utf8')
        result.fields.push({ name })
        offset = end + 1 + 4 + 2 + 4 + 2 + 4 + 2 // skip tableOID..format (18 bytes)
      }
    } else if (type === 0x44) {
      // 'D' DataRow
      const rowCount = payload.readUInt16BE(0)
      const row = {}
      let offset = 2
      for (let i = 0; i < rowCount; i++) {
        const len = payload.readInt32BE(offset)
        offset += 4
        if (len === -1) {
          row[result.fields[i].name] = null
        } else {
          row[result.fields[i].name] = payload.slice(offset, offset + len).toString('utf8')
          offset += len
        }
      }
      result.rows.push(row)
    } else if (type === 0x43) {
      // 'C' CommandComplete — tag like "INSERT 0 1" or "SELECT 5"
      const tag = payload.slice(0, payload.length - 1).toString('utf8')
      result.command = tag
      const words = tag.split(' ')
      const last = words[words.length - 1]
      if (/^\d+$/.test(last)) result.rowCount = parseInt(last, 10)
    } else if (type === 0x49) {
      // 'I' EmptyQueryResponse
    } else if (type === 0x5a) {
      // 'Z' ReadyForQuery — query finished
      const resolve = this._queryResolve
      this._queryResolve = null
      this._currentResult = null
      if (resolve) resolve(result)
    } else if (type === 0x53 || type === 0x4e) {
      // 'S' ParameterStatus / 'N' Notice — ignore mid-query
    }
  }

  _parseError(payload) {
    let offset = 0
    let message = 'Database error'
    while (offset < payload.length) {
      const code = payload.readUInt8(offset)
      offset += 1
      if (code === 0) break
      const end = payload.indexOf(0, offset)
      const text = payload.slice(offset, end).toString('utf8')
      offset = end + 1
      // M = primary message, C = SQLSTATE code, D = detail
      if (code === 0x4d) message = text
    }
    return message
  }
}

// ---------------------------------------------------------------------------
// Helpers used by the model files to build safe SQL (simple protocol has no
// parameter binding, so we escape values ourselves).
// ---------------------------------------------------------------------------

/** Convert a JS value into a safe SQL literal. */
function sqlLiteral(value) {
  if (value === null || value === undefined) return 'NULL'
  if (typeof value === 'number') return String(value)
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE'
  if (value instanceof Date) return `'${value.toISOString()}'`
  const str = String(value)
  return `'${str.replace(/'/g, "''")}'`
}

/** Safely quote an identifier (table/column name) with double quotes. */
function sqlIdent(name) {
  return `"${String(name).replace(/"/g, '""')}"`
}

/** Build a complete INSERT ... VALUES ... statement from an object. */
function insertSql(table, values, returning) {
  const cols = Object.keys(values)
  const colSql = cols.map(c => sqlIdent(c)).join(', ')
  const valSql = cols.map(c => sqlLiteral(values[c])).join(', ')
  let sql = `INSERT INTO ${sqlIdent(table)} (${colSql}) VALUES (${valSql})`
  if (returning && returning.length) {
    sql += ' RETURNING ' + returning.map(c => sqlIdent(c)).join(', ')
  }
  return sql
}

/** Build a SELECT statement with an optional WHERE clause. */
function selectSql(table, where, orderBy, limit) {
  let sql = `SELECT * FROM ${sqlIdent(table)}`
  if (where && Object.keys(where).length) {
    const parts = Object.keys(where).map(k => `${sqlIdent(k)} = ${sqlLiteral(where[k])}`)
    sql += ' WHERE ' + parts.join(' AND ')
  }
  if (orderBy) sql += ' ORDER BY ' + orderBy
  if (limit) sql += ` LIMIT ${Number(limit)}`
  return sql
}

/** Build an UPDATE statement from an object, with a WHERE clause. */
function updateSql(table, values, where) {
  const setParts = Object.keys(values).map(k => `${sqlIdent(k)} = ${sqlLiteral(values[k])}`)
  const whereParts = Object.keys(where).map(k => `${sqlIdent(k)} = ${sqlLiteral(where[k])}`)
  return `UPDATE ${sqlIdent(table)} SET ${setParts.join(', ')} WHERE ${whereParts.join(' AND ')}`
}

function deleteSql(table, where) {
  const whereParts = Object.keys(where).map(k => `${sqlIdent(k)} = ${sqlLiteral(where[k])}`)
  return `DELETE FROM ${sqlIdent(table)} WHERE ${whereParts.join(' AND ')}`
}

/** Small "hash" used ONLY for this offline learning setup. */
function hashPassword(password) {
  return crypto.createHash('sha256').update(password).digest('hex')
}

module.exports = { TinyPG, sqlLiteral, sqlIdent, insertSql, selectSql, updateSql, deleteSql, hashPassword }
