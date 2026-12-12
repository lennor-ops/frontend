/**
 * 接口统一出口
 * 所有函数返回的都是后端响应体里的 data 字段（由 request 拦截器剥离）。
 *
 * 分页约定：请求 query 使用 cursor + size，响应为
 * { items: [], nextCursor: string|null, hasMore: boolean }
 */
import request from './request'

/** 分页默认条数 */
export const PAGE_SIZE = 20

/**
 * 构造分页参数，过滤掉空值，避免出现 cursor=undefined
 * @param {object} params
 * @param {string} [params.cursor]
 * @param {number} [params.size]
 * @returns {object}
 */
function pageParams({ cursor, size } = {}) {
  const params = { size: size || PAGE_SIZE }
  if (cursor) params.cursor = cursor
  return params
}

/* ============================ 认证 ============================ */

export const authApi = {
  /** 注册 */
  register({ username, password, email }) {
    return request.post('/auth/register', { username, password, email })
  },
  /** 登录 */
  login({ username, password }) {
    return request.post('/auth/login', { username, password })
  },
  /** 刷新令牌 */
  refresh(refreshToken) {
    return request.post('/auth/refresh', { refreshToken })
  },
  /** 退出登录（需要登录） */
  logout() {
    return request.post('/auth/logout')
  },
  /** 检查用户名是否可用 */
  checkUsername(username) {
    return request.get('/auth/check-username', { params: { username } })
  }
}

/* ============================ 用户 ============================ */

export const userApi = {
  /** 用户主页信息 */
  getUser(id) {
    return request.get(`/users/${id}`)
  },
  /** 修改我的资料，字段：昵称、头像地址、简介 */
  updateMe(payload) {
    return request.patch('/users/me', payload)
  },
  /** 某个用户的帖子 */
  getUserPosts(id, params = {}) {
    return request.get(`/users/${id}/posts`, { params: pageParams(params) })
  },
  /** 关注用户 */
  follow(id) {
    return request.post(`/users/${id}/follow`)
  },
  /** 取消关注 */
  unfollow(id) {
    return request.delete(`/users/${id}/follow`)
  },
  /** 粉丝列表 */
  getFollowers(id, params = {}) {
    return request.get(`/users/${id}/followers`, { params: pageParams(params) })
  },
  /** 关注列表 */
  getFollowing(id, params = {}) {
    return request.get(`/users/${id}/following`, { params: pageParams(params) })
  },
  /** 我赞过的帖子 */
  getMyLikes(params = {}) {
    return request.get('/users/me/likes', { params: pageParams(params) })
  },
  /** 我收藏的帖子 */
  getMyCollections(params = {}) {
    return request.get('/users/me/collections', { params: pageParams(params) })
  }
}

/* ============================ 板块 ============================ */

export const topicApi = {
  /** 全部板块 */
  getTopics() {
    return request.get('/topics')
  },
  /** 单个板块 */
  getTopic(slug) {
    return request.get(`/topics/${slug}`)
  }
}

/* ============================ 帖子 ============================ */

export const postApi = {
  /** 发布帖子，返回 { id, status } */
  create({ topicId, title, content, images }) {
    return request.post('/posts', { topicId, title, content, images: images || [] })
  },
  /** 帖子详情 */
  getPost(id) {
    return request.get(`/posts/${id}`)
  },
  /** 编辑帖子，字段：标题、正文、图片列表 */
  update(id, payload) {
    return request.patch(`/posts/${id}`, payload)
  },
  /** 删除帖子 */
  remove(id) {
    return request.delete(`/posts/${id}`)
  },
  /** 板块下的帖子，sort: new | hot */
  getTopicPosts(slug, params = {}) {
    const { sort = 'new', ...rest } = params
    return request.get(`/topics/${slug}/posts`, {
      params: { sort, ...pageParams(rest) }
    })
  },
  /** 关注流 / 推荐流 */
  getFeed(params = {}) {
    return request.get('/feed', { params: pageParams(params) })
  },
  /** 搜索帖子 */
  search({ q, cursor, size } = {}) {
    return request.get('/search', {
      params: { q: q || '', type: 'post', ...pageParams({ cursor, size }) }
    })
  }
}

/* ============================ 评论 ============================ */

export const commentApi = {
  /**
   * 帖子的顶级评论
   *
   * @param {object} params
   * @param {string} [params.sort] hot = 按点赞数倒序，其它（默认）按时间倒序。
   *   切换排序必须从第一页开始：两种排序的游标互不通用。
   */
  getComments(postId, params = {}) {
    const { sort, ...rest } = params
    return request.get(`/posts/${postId}/comments`, {
      params: { ...pageParams(rest), ...(sort ? { sort } : {}) }
    })
  },
  /** 某条评论下的回复（楼中楼） */
  getReplies(commentId, params = {}) {
    return request.get(`/comments/${commentId}/replies`, { params: pageParams(params) })
  },
  /**
   * 发表评论
   * @param {number|string} postId
   * @param {{content: string, rootId?: number, parentId?: number, replyToUserId?: number}} payload
   */
  create(postId, payload) {
    return request.post(`/posts/${postId}/comments`, payload)
  },
  /** 删除评论 */
  remove(id) {
    return request.delete(`/comments/${id}`)
  }
}

/* ============================ 互动 ============================ */

export const interactionApi = {
  /** 点赞帖子 */
  likePost(id) {
    return request.post(`/posts/${id}/like`)
  },
  /** 取消点赞帖子 */
  unlikePost(id) {
    return request.delete(`/posts/${id}/like`)
  },
  /** 收藏帖子 */
  collectPost(id) {
    return request.post(`/posts/${id}/collect`)
  },
  /** 取消收藏帖子 */
  uncollectPost(id) {
    return request.delete(`/posts/${id}/collect`)
  },
  /** 点赞评论 */
  likeComment(id) {
    return request.post(`/comments/${id}/like`)
  },
  /** 取消点赞评论 */
  unlikeComment(id) {
    return request.delete(`/comments/${id}/like`)
  }
}

/* ============================ 通知 ============================ */

export const notificationApi = {
  /** 通知列表 */
  getList(params = {}) {
    return request.get('/notifications', { params: pageParams(params) })
  },
  /**
   * 未读数量
   * @param {object} options axios 配置，如 { allowGuest: true, silent: true }
   */
  getUnreadCount(options = {}) {
    return request.get('/notifications/unread-count', options)
  },
  /** 把 id <= upToId 的通知标记为已读 */
  markRead(upToId) {
    return request.post('/notifications/read', { upToId })
  }
}

/* ============================ 举报 ============================ */

export const reportApi = {
  /**
   * 提交举报
   * @param {{bizType: string, bizId: number|string, reasonType: string, reason?: string}} payload
   */
  create(payload) {
    return request.post('/reports', payload)
  }
}

/* ============================ 管理后台 ============================ */

export const adminApi = {
  /**
   * 审核队列
   * @param {{status?: number|string, cursor?: string, size?: number}} params
   * @param {object} options 额外的 axios 配置（如 { silent: true } 静默请求）
   */
  getAudits(params = {}, options = {}) {
    const { status, cursor, size } = params
    const query = { ...pageParams({ cursor, size }) }
    if (status !== undefined && status !== null && status !== '') query.status = status
    return request.get('/admin/audits', { params: query, ...options })
  },
  /** 审核通过 */
  approveAudit(id) {
    return request.post(`/admin/audits/${id}/approve`)
  },
  /** 审核拒绝 */
  rejectAudit(id, remark) {
    return request.post(`/admin/audits/${id}/reject`, { remark })
  },
  /**
   * 举报队列
   * @param {{status?: number|string, cursor?: string, size?: number}} params
   * @param {object} options 额外的 axios 配置
   */
  getReports(params = {}, options = {}) {
    const { status, cursor, size } = params
    const query = { ...pageParams({ cursor, size }) }
    if (status !== undefined && status !== null && status !== '') query.status = status
    return request.get('/admin/reports', { params: query, ...options })
  },
  /** 下架帖子 */
  takedownPost(id, remark) {
    return request.post(`/admin/posts/${id}/takedown`, { remark })
  }
}

/* ============================ 上传 ============================ */

export const uploadApi = {
  /**
   * 上传图片
   * @param {File} file 原始 File 对象
   * @returns {Promise<{url: string}>}
   */
  uploadImage(file) {
    const formData = new FormData()
    formData.append('file', file)
    return request.post('/upload/image', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60000
    })
  }
}
